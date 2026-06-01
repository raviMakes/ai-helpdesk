import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/db";
import { getUserFromRequest } from "@/lib/auth";
import { getEmbedding } from "@/lib/openai";
import { logAction } from "@/lib/audit";
import { Role } from "@prisma/client";

const articleCreateSchema = z.object({
  title: z.string().min(3, "Title must be at least 3 characters"),
  content: z.string().min(10, "Content must be at least 10 characters"),
});

export async function GET(req: NextRequest) {
  try {
    const payload = getUserFromRequest(req);
    if (!payload) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search") || "";

    const articles = await prisma.article.findMany({
      where: {
        organizationId: payload.organizationId,
        OR: search
          ? [
              { title: { contains: search, mode: "insensitive" } },
              { content: { contains: search, mode: "insensitive" } },
            ]
          : undefined,
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({ articles });
  } catch (error) {
    console.error("[Articles GET Error]:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const payload = getUserFromRequest(req);
    if (!payload) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Role-based Access Control (Only ADMIN and AGENT can create articles)
    if (payload.role !== Role.ADMIN && payload.role !== Role.AGENT) {
      return NextResponse.json({ error: "Forbidden: Insufficient privileges" }, { status: 403 });
    }

    const body = await req.json();
    const validatedData = articleCreateSchema.parse(body);

    // Create the article
    const article = await prisma.article.create({
      data: {
        title: validatedData.title,
        content: validatedData.content,
        organizationId: payload.organizationId,
      },
    });

    // Generate vector embedding
    try {
      const vector = await getEmbedding(`${validatedData.title}\n${validatedData.content}`);
      const connectionString = process.env.DATABASE_URL || "";
      const isSqlite = connectionString.startsWith("file:") || connectionString.includes(".db");

      if (isSqlite) {
        await prisma.article.update({
          where: { id: article.id },
          data: { embedding: JSON.stringify(vector) },
        });
      } else {
        const vectorString = `[${vector.join(",")}]`;
        // Update vector embedding in db
        await prisma.$executeRawUnsafe(
          `UPDATE "Article" SET embedding = $1::vector WHERE id = $2`,
          vectorString,
          article.id
        );
      }
    } catch (vectorError) {
      console.error("[Embedding Generation Failed] Saved article without vector:", vectorError);
    }

    // Write audit log
    await logAction(payload.userId, "ARTICLE_CREATED", {
      articleId: article.id,
      title: article.title,
      organizationId: payload.organizationId,
    });

    return NextResponse.json({
      message: "Article created successfully",
      article,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0].message }, { status: 400 });
    }
    console.error("[Articles POST Error]:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
