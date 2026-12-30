import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/db";
import { getUserFromRequest } from "@/lib/auth";
import { logAction } from "@/lib/audit";
import { Prisma, Role, TicketStatus, TicketPriority } from "@prisma/client";

const ticketUpdateSchema = z.object({
  status: z.nativeEnum(TicketStatus).optional(),
  priority: z.nativeEnum(TicketPriority).optional(),
  agentId: z.string().uuid().nullable().optional(),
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

    const ticket = await prisma.ticket.findFirst({
      where: {
        id,
        organizationId: payload.organizationId,
        // Customers only see their own tickets
        customerId: payload.role === Role.CUSTOMER ? payload.userId : undefined,
      },
      include: {
        customer: {
          select: { id: true, name: true, email: true },
        },
        agent: {
          select: { id: true, name: true, email: true },
        },
        messages: {
          include: {
            sender: {
              select: { id: true, name: true, role: true },
            },
          },
          orderBy: { createdAt: "asc" },
        },
      },
    });

    if (!ticket) {
      return NextResponse.json({ error: "Ticket not found" }, { status: 404 });
    }

    return NextResponse.json({ ticket });
  } catch (error) {
    console.error("[Ticket Detail GET Error]:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

export async function PUT(req: NextRequest, { params }: RouteParams) {
  try {
    const payload = getUserFromRequest(req);
    if (!payload) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const body = await req.json();
    const validatedData = ticketUpdateSchema.parse(body);

    const ticket = await prisma.ticket.findFirst({
      where: {
        id,
        organizationId: payload.organizationId,
        // Customers only modify their own tickets
        customerId: payload.role === Role.CUSTOMER ? payload.userId : undefined,
      },
    });

    if (!ticket) {
      return NextResponse.json({ error: "Ticket not found" }, { status: 404 });
    }

    // Role restrictions:
    // Customers can ONLY update status (e.g. mark as RESOLVED) or close tickets.
    // They cannot assign agents or change priorities.
    if (payload.role === Role.CUSTOMER) {
      if (validatedData.priority || validatedData.agentId !== undefined) {
        return NextResponse.json(
          { error: "Forbidden: Customers cannot assign agents or modify priority" },
          { status: 403 }
        );
      }
    }

    const updateData: Prisma.TicketUncheckedUpdateInput = {};
    if (validatedData.status !== undefined) updateData.status = validatedData.status;
    if (validatedData.priority !== undefined) updateData.priority = validatedData.priority;
    if (validatedData.agentId !== undefined) updateData.agentId = validatedData.agentId;

    const updatedTicket = await prisma.ticket.update({
      where: { id },
      data: updateData,
      include: {
        customer: {
          select: { id: true, name: true, email: true },
        },
        agent: {
          select: { id: true, name: true, email: true },
        },
      },
    });

    // Write audit log
    await logAction(payload.userId, "TICKET_UPDATED", {
      ticketId: id,
      updates: updateData,
      organizationId: payload.organizationId,
    });

    return NextResponse.json({
      message: "Ticket updated successfully",
      ticket: updatedTicket,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0].message }, { status: 400 });
    }
    console.error("[Ticket Detail PUT Error]:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: RouteParams) {
  try {
    const payload = getUserFromRequest(req);
    if (!payload) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Only Admin role can delete tickets
    if (payload.role !== Role.ADMIN) {
      return NextResponse.json({ error: "Forbidden: Admin privileges required" }, { status: 403 });
    }

    const { id } = await params;

    const ticket = await prisma.ticket.findFirst({
      where: {
        id,
        organizationId: payload.organizationId,
      },
    });

    if (!ticket) {
      return NextResponse.json({ error: "Ticket not found" }, { status: 404 });
    }

    await prisma.ticket.delete({
      where: { id },
    });

    // Write audit log
    await logAction(payload.userId, "TICKET_DELETED", {
      ticketId: id,
      subject: ticket.subject,
      organizationId: payload.organizationId,
    });

    return NextResponse.json({
      message: "Ticket deleted successfully",
    });
  } catch (error) {
    console.error("[Ticket Detail DELETE Error]:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
