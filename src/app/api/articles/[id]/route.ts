import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/db";
import { getUserFromRequest } from "@/lib/auth";
import { getEmbedding } from "@/lib/openai";
import { logAction } from "@/lib/audit";
import { Role } from "@prisma/client";

const articleUpdateSchema = z.object({
  title: z.string().min(3, "Title must be at least 3 characters").optional(),
  content: z.string().min(10, "Content must be at least 10 characters").optional(),
});

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function GET(req: NextRequest, { params }: RouteParams) {
  try {
    const payload = getUserFromRequest(req);
    if (!payload) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;

    const article = await prisma.article.findFirst({
      where: {
        id,
        organizationId: payload.organizationId,
      },
    });

    if (!article) {
      return NextResponse.json({ error: "Article not found" }, { status: 404 });
    }

    return NextResponse.json({ article });
  } catch (error) {
    console.error("[Article Detail GET Error]:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

export async function PUT(req: NextRequest, { params }: RouteParams) {
  try {
    const payload = getUserFromRequest(req);
    if (!payload) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Role-based Access Control (Only ADMIN and AGENT can edit articles)
    if (payload.role !== Role.ADMIN && payload.role !== Role.AGENT) {
      return NextResponse.json({ error: "Forbidden: Insufficient privileges" }, { status: 403 });
    }

    const { id } = await params;
    const body = await req.json();
    const validatedData = articleUpdateSchema.parse(body);

    const article = await prisma.article.findFirst({
      where: {
        id,
        organizationId: payload.organizationId,
      },
    });

    if (!article) {
      return NextResponse.json({ error: "Article not found" }, { status: 404 });
    }

    // Update article details
    const updatedArticle = await prisma.article.update({
      where: { id },
      data: {
        title: validatedData.title ?? article.title,
        content: validatedData.content ?? article.content,
      },
    });

    // Re-generate vector embedding if content or title changed
    if (validatedData.title || validatedData.content) {
      try {
        const vector = await getEmbedding(`${updatedArticle.title}\n${updatedArticle.content}`);
        const connectionString = process.env.DATABASE_URL || "";
        const isSqlite = connectionString.startsWith("file:") || connectionString.includes(".db");

        if (isSqlite) {
          await prisma.article.update({
            where: { id: updatedArticle.id },
            data: { embedding: JSON.stringify(vector) },
          });
        } else {
          const vectorString = `[${vector.join(",")}]`;
          await prisma.$executeRawUnsafe(
            `UPDATE "Article" SET embedding = $1::vector WHERE id = $2`,
            vectorString,
            updatedArticle.id
          );
        }
      } catch (vectorError) {
        console.error("[Embedding Generation Failed] Updated article without new vector:", vectorError);
      }
    }

    // Write audit log
    await logAction(payload.userId, "ARTICLE_UPDATED", {
      articleId: updatedArticle.id,
      title: updatedArticle.title,
      organizationId: payload.organizationId,
    });

    return NextResponse.json({
      message: "Article updated successfully",
      article: updatedArticle,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0].message }, { status: 400 });
    }
    console.error("[Article Detail PUT Error]:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: RouteParams) {
  try {
    const payload = getUserFromRequest(req);
    if (!payload) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Role-based Access Control (Only ADMIN and AGENT can delete articles)
    if (payload.role !== Role.ADMIN && payload.role !== Role.AGENT) {
      return NextResponse.json({ error: "Forbidden: Insufficient privileges" }, { status: 403 });
    }

    const { id } = await params;

    const article = await prisma.article.findFirst({
      where: {
        id,
        organizationId: payload.organizationId,
      },
    });

    if (!article) {
      return NextResponse.json({ error: "Article not found" }, { status: 404 });
    }

    await prisma.article.delete({
      where: { id },
    });

    // Write audit log
    await logAction(payload.userId, "ARTICLE_DELETED", {
      articleId: id,
      title: article.title,
      organizationId: payload.organizationId,
    });

    return NextResponse.json({
      message: "Article deleted successfully",
    });
  } catch (error) {
    console.error("[Article Detail DELETE Error]:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
