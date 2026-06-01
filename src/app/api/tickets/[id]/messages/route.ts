import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/db";
import { getUserFromRequest } from "@/lib/auth";
import { Role, SenderType } from "@prisma/client";

const messageCreateSchema = z.object({
  content: z.string().min(1, "Message content cannot be empty"),
});

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function POST(req: NextRequest, { params }: RouteParams) {
  try {
    const payload = getUserFromRequest(req);
    if (!payload) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const body = await req.json();
    const validatedData = messageCreateSchema.parse(body);

    const ticket = await prisma.ticket.findFirst({
      where: {
        id,
        organizationId: payload.organizationId,
        // Customer can only write to their own tickets
        customerId: payload.role === Role.CUSTOMER ? payload.userId : undefined,
      },
    });

    if (!ticket) {
      return NextResponse.json({ error: "Ticket not found" }, { status: 404 });
    }

    // Determine sender type based on role
    let senderType: SenderType = SenderType.USER;
    if (payload.role === Role.AGENT || payload.role === Role.ADMIN) {
      senderType = SenderType.USER; // Human agents are USERs.
    }

    const message = await prisma.message.create({
      data: {
        content: validatedData.content,
        ticketId: ticket.id,
        senderId: payload.userId,
        senderType,
      },
      include: {
        sender: {
          select: { id: true, name: true, role: true },
        },
      },
    });

    // If an agent messages and the ticket is OPEN, transition status to IN_PROGRESS
    if (
      (payload.role === Role.AGENT || payload.role === Role.ADMIN) &&
      ticket.status === TicketStatus_OPEN()
    ) {
      await prisma.ticket.update({
        where: { id: ticket.id },
        data: { status: "IN_PROGRESS" },
      });
    }

    return NextResponse.json({
      message: "Message sent successfully",
      chatMessage: message,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0].message }, { status: 400 });
    }
    console.error("[Ticket Message Error]:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

// Helper to avoid build check warnings on enum references before imports resolve
function TicketStatus_OPEN() {
  return "OPEN";
}
