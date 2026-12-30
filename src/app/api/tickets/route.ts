import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/db";
import { getUserFromRequest } from "@/lib/auth";
import { logAction } from "@/lib/audit";
import { Prisma, Role, TicketStatus, TicketPriority } from "@prisma/client";

const ticketCreateSchema = z.object({
  subject: z.string().min(3, "Subject must be at least 3 characters"),
  description: z.string().min(10, "Description must be at least 10 characters"),
  priority: z.nativeEnum(TicketPriority).optional().default(TicketPriority.MEDIUM),
});

export async function GET(req: NextRequest) {
  try {
    const payload = getUserFromRequest(req);
    if (!payload) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const status = searchParams.get("status") as TicketStatus | null;
    const priority = searchParams.get("priority") as TicketPriority | null;

    // Filter tickets depending on user role
    const whereClause: Prisma.TicketWhereInput = {
      organizationId: payload.organizationId,
    };

    if (payload.role === Role.CUSTOMER) {
      // Customers only see their own tickets
      whereClause.customerId = payload.userId;
    }

    if (status) {
      whereClause.status = status;
    }
    if (priority) {
      whereClause.priority = priority;
    }

    const tickets = await prisma.ticket.findMany({
      where: whereClause,
      include: {
        customer: {
          select: { id: true, name: true, email: true },
        },
        agent: {
          select: { id: true, name: true, email: true },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({ tickets });
  } catch (error) {
    console.error("[Tickets GET Error]:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const payload = getUserFromRequest(req);
    if (!payload) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const validatedData = ticketCreateSchema.parse(body);

    const ticket = await prisma.ticket.create({
      data: {
        subject: validatedData.subject,
        description: validatedData.description,
        priority: validatedData.priority,
        status: TicketStatus.OPEN,
        organizationId: payload.organizationId,
        customerId: payload.userId,
      },
      include: {
        customer: {
          select: { id: true, name: true, email: true },
        },
      },
    });

    // Write audit log
    await logAction(payload.userId, "TICKET_CREATED", {
      ticketId: ticket.id,
      subject: ticket.subject,
      customerId: payload.userId,
      organizationId: payload.organizationId,
    });

    return NextResponse.json({
      message: "Ticket created successfully",
      ticket,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0].message }, { status: 400 });
    }
    console.error("[Tickets POST Error]:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
