import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/db";
import { getUserFromRequest } from "@/lib/auth";
import { ConversationStatus, Prisma, Role } from "@prisma/client";

const chatInitSchema = z.object({
  orgId: z.string().uuid("Organization ID is required"),
  sessionId: z.string().min(5, "Session ID must be defined"),
});

export async function GET(req: NextRequest) {
  try {
    const payload = getUserFromRequest(req);
    const { searchParams } = new URL(req.url);
    const sessionId = searchParams.get("sessionId");

    const whereClause: Prisma.ConversationWhereInput = {};

    if (payload) {
      whereClause.organizationId = payload.organizationId;
      if (payload.role === Role.CUSTOMER) {
        whereClause.customerId = payload.userId;
      }
    } else if (sessionId) {
      whereClause.customerSessionId = sessionId;
    } else {
      return NextResponse.json({ error: "Session or authentication required" }, { status: 400 });
    }

    const conversations = await prisma.conversation.findMany({
      where: whereClause,
      include: {
        messages: {
          orderBy: { createdAt: "asc" },
        },
      },
      orderBy: { updatedAt: "desc" },
    });

    return NextResponse.json({ conversations });
  } catch (error) {
    console.error("[Chat GET Error]:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const validatedData = chatInitSchema.parse(body);

    const payload = getUserFromRequest(req);

    // Find or create conversation
    let conversation = await prisma.conversation.findFirst({
      where: {
        organizationId: validatedData.orgId,
        customerSessionId: validatedData.sessionId,
        status: { not: ConversationStatus.RESOLVED },
      },
      include: {
        messages: {
          orderBy: { createdAt: "asc" },
        },
      },
    });

    if (!conversation) {
      conversation = await prisma.conversation.create({
        data: {
          organizationId: validatedData.orgId,
          customerSessionId: validatedData.sessionId,
          customerId: payload?.userId || null,
          status: ConversationStatus.BOT,
        },
        include: {
          messages: true,
        },
      });
    }

    return NextResponse.json({ conversation });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0].message }, { status: 400 });
    }
    console.error("[Chat Init Error]:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
