import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/db";
import { getUserFromRequest } from "@/lib/auth";
import { ragSearch, generateAIResponse } from "@/lib/openai";
import { ConversationStatus, SenderType } from "@prisma/client";

const chatMessageSchema = z.object({
  conversationId: z.string().uuid("Invalid conversation ID"),
  content: z.string().min(1, "Content cannot be empty"),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const validatedData = chatMessageSchema.parse(body);

    const payload = getUserFromRequest(req);

    const conversation = await prisma.conversation.findUnique({
      where: { id: validatedData.conversationId },
    });

    if (!conversation) {
      return NextResponse.json({ error: "Conversation not found" }, { status: 404 });
    }

    if (conversation.status === ConversationStatus.RESOLVED) {
      return NextResponse.json({ error: "Conversation is resolved/closed" }, { status: 400 });
    }

    // Save user message
    const userMessage = await prisma.message.create({
      data: {
        content: validatedData.content,
        conversationId: conversation.id,
        senderId: payload?.userId || null,
        senderType: SenderType.USER,
      },
    });

    // If conversation is in BOT mode, AI will search articles and generate a response
    if (conversation.status === ConversationStatus.BOT) {
      // 1. Fetch recent message history (last 8 messages for context)
      const history = await prisma.message.findMany({
        where: { conversationId: conversation.id },
        orderBy: { createdAt: "desc" },
        take: 8,
      });

      // Reverse so it's chronological for the prompt
      const promptHistory = history
        .reverse()
        .map(msg => ({
          role: msg.senderType === SenderType.USER ? ("user" as const) : ("assistant" as const),
          content: msg.content,
        }));

      // 2. Query vector DB (RAG search)
      const contextArticles = await ragSearch(validatedData.content, conversation.organizationId, 3);

      // 3. Request OpenAI completion
      const aiReply = await generateAIResponse(promptHistory, contextArticles);

      // 4. Save AI message
      const botMessage = await prisma.message.create({
        data: {
          content: aiReply,
          conversationId: conversation.id,
          senderType: SenderType.AI,
        },
      });

      // Update conversation timestamp
      await prisma.conversation.update({
        where: { id: conversation.id },
        data: { updatedAt: new Date() },
      });

      return NextResponse.json({
        userMessage,
        aiMessage: botMessage,
      });
    }

    // If conversation is ESCALATED (Agent Queue), we just save user message and return it
    // The frontend/agents will see it. We can append a small notice if it's the first message after escalation.
    await prisma.conversation.update({
      where: { id: conversation.id },
      data: { updatedAt: new Date() },
    });

    return NextResponse.json({
      userMessage,
      status: "escalated",
      message: "Message received. Agent will respond shortly.",
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0].message }, { status: 400 });
    }
    console.error("[Chat Message Error]:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
