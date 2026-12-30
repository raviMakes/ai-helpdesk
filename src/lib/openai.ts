import { OpenAI } from "openai";
import prisma from "./db";

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY || "mock-key",
});

// Helper to determine if OpenAI is mocked
const isMocked = !process.env.OPENAI_API_KEY || process.env.OPENAI_API_KEY.includes("mock");

/**
 * Generate 1536-dimensional embedding using OpenAI's embedding model
 */
export async function getEmbedding(text: string): Promise<number[]> {
  if (isMocked) {
    // Generate mock embedding vector of size 1536
    const vector = new Array(1536).fill(0).map(() => Math.random() - 0.5);
    // Normalize vector
    const magnitude = Math.sqrt(vector.reduce((sum, val) => sum + val * val, 0));
    return vector.map(val => val / magnitude);
  }

  try {
    const response = await openai.embeddings.create({
      model: "text-embedding-3-small",
      input: text.replace(/\n/g, " "),
    });
    return response.data[0].embedding;
  } catch (error) {
    console.error("[OpenAI Embedding Error] Falling back to mock vector:", error);
    const vector = new Array(1536).fill(0).map(() => Math.random() - 0.5);
    const magnitude = Math.sqrt(vector.reduce((sum, val) => sum + val * val, 0));
    return vector.map(val => val / magnitude);
  }
}

interface SearchResult {
  id: string;
  title: string;
  content: string;
  score: number;
}

interface RawArticleRow {
  id: string;
  title: string;
  content: string;
  similarity: number | string | null;
}

/**
 * Perform RAG vector search or text fallback in PostgreSQL
 */
export async function ragSearch(
  queryText: string,
  organizationId: string,
  limit: number = 3
): Promise<SearchResult[]> {
  try {
    const embedding = await getEmbedding(queryText);
    const connectionString = process.env.DATABASE_URL || "";
    const isSqlite = connectionString.startsWith("file:") || connectionString.includes(".db");

    if (isSqlite) {
      // In SQLite, load articles and rank similarity in memory
      const articles = await prisma.article.findMany({
        where: {
          organizationId,
          NOT: { embedding: null },
        },
      });

      const scored = articles.map(art => {
        let score = 0;
        try {
          const artEmbedding = JSON.parse(art.embedding || "[]");
          if (Array.isArray(artEmbedding) && artEmbedding.length === embedding.length) {
            // OpenAI vectors are normalized (magnitude 1), so cosine similarity is the dot product
            score = embedding.reduce((sum, val, idx) => sum + val * artEmbedding[idx], 0);
          }
        } catch (e) {
          console.error("Failed to parse embedding for article:", art.id, e);
        }
        return {
          id: art.id,
          title: art.title,
          content: art.content,
          score,
        };
      });

      return scored
        .sort((a, b) => b.score - a.score)
        .slice(0, limit);
    }

    const embeddingString = `[${embedding.join(",")}]`;

    // Query pgvector using raw SQL. Cosine distance is used (<=>)
    const results = await prisma.$queryRawUnsafe<RawArticleRow[]>(
      `SELECT id, title, content, 
              (1 - (embedding <=> $1::vector)) as similarity
       FROM "Article" 
       WHERE "organizationId" = $2 AND embedding IS NOT NULL
       ORDER BY embedding <=> $1::vector
       LIMIT $3`,
      embeddingString,
      organizationId,
      limit
    );

    return results.map(row => ({
      id: row.id,
      title: row.title,
      content: row.content,
      score: Number(row.similarity || 0),
    }));
  } catch (error) {
    console.warn("[RAG Search] Vector database failed, falling back to full-text keyword search:", error);

    // Text search fallback (ILIKE search on title and content)
    const articles = await prisma.article.findMany({
      where: {
        organizationId,
        OR: [
          { title: { contains: queryText } },
          { content: { contains: queryText } },
        ],
      },
      take: limit,
    });

    return articles.map(article => ({
      id: article.id,
      title: article.title,
      content: article.content,
      score: 0.5, // default fallback similarity score
    }));
  }
}

/**
 * Generate AI chatbot response using context articles and history
 */
export async function generateAIResponse(
  conversationHistory: Array<{ role: "user" | "assistant" | "system"; content: string }>,
  contextArticles: Array<{ title: string; content: string }>
): Promise<string> {
  const contextBlock = contextArticles.length > 0
    ? `Use the following knowledge base articles to answer the user's question. If the information is not in the articles, use your general knowledge but state that it's not officially documented.
---
${contextArticles.map((art, idx) => `[Article ${idx + 1}] Title: ${art.title}\nContent: ${art.content}`).join("\n\n")}
---`
    : `No matching articles found in the knowledge base. Answer the user's question politely and offer to escalate to a human agent if needed.`;

  const systemMessage = {
    role: "system" as const,
    content: `You are an AI support assistant for a premium enterprise customer support platform. Your goal is to resolve client queries accurately and politely.
${contextBlock}
Always format your response cleanly. If the issue is complex, invite the customer to escalate the chat to a live support agent.`
  };

  const messages = [systemMessage, ...conversationHistory];

  if (isMocked) {
    // Generate simulated reply
    await new Promise(resolve => setTimeout(resolve, 800));
    if (contextArticles.length > 0) {
      return `[AI Support Bot (Offline Mode)] Based on our knowledge base, here is some information about **${contextArticles[0].title}**:\n\n${contextArticles[0].content.substring(0, 150)}...\n\nI hope this answers your query! If you need further help, please feel free to ask or click "Escalate to Agent" to speak with a human.`;
    }
    return `[AI Support Bot (Offline Mode)] I'm here to help! I couldn't find a direct match in our database, but I can assist you with general queries. Would you like to escalate this ticket to a human agent?`;
  }

  try {
    const response = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      messages: messages.map(m => ({ role: m.role, content: m.content })),
      temperature: 0.3,
      max_tokens: 500,
    });
    return response.choices[0].message.content || "I apologize, I'm having trouble processing that query.";
  } catch (error) {
    console.error("[OpenAI Chat Error] Fallback response:", error);
    return `[AI Support Bot (Service Unavailable)] I'm sorry, I'm currently experiencing connectivity issues with the AI provider. Let me know if you would like me to escalate this chat to a human agent.`;
  }
}
