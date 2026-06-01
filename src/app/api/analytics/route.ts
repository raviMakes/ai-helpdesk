import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db";
import { getUserFromRequest } from "@/lib/auth";
import { Role, ConversationStatus, TicketStatus } from "@prisma/client";

export async function GET(req: NextRequest) {
  try {
    const payload = getUserFromRequest(req);
    if (!payload) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Role-based Access Control (Only ADMIN and AGENT can fetch analytics)
    if (payload.role !== Role.ADMIN && payload.role !== Role.AGENT) {
      return NextResponse.json({ error: "Forbidden: Access denied" }, { status: 403 });
    }

    const orgId = payload.organizationId;

    // 1. Fetch tickets summary
    const tickets = await prisma.ticket.findMany({
      where: { organizationId: orgId },
      select: {
        id: true,
        status: true,
        priority: true,
        createdAt: true,
      },
    });

    const totalTickets = tickets.length;
    const ticketStatusCounts = {
      OPEN: tickets.filter(t => t.status === TicketStatus.OPEN).length,
      IN_PROGRESS: tickets.filter(t => t.status === TicketStatus.IN_PROGRESS).length,
      RESOLVED: tickets.filter(t => t.status === TicketStatus.RESOLVED).length,
    };

    const ticketPriorityCounts = {
      LOW: tickets.filter(t => t.priority === "LOW").length,
      MEDIUM: tickets.filter(t => t.priority === "MEDIUM").length,
      HIGH: tickets.filter(t => t.priority === "HIGH").length,
    };

    // 2. Fetch conversations summary for AI Deflection Rate
    const conversations = await prisma.conversation.findMany({
      where: { organizationId: orgId },
      select: {
        id: true,
        status: true,
      },
    });

    const totalConversations = conversations.length;
    const conversationStatusCounts = {
      BOT: conversations.filter(c => c.status === ConversationStatus.BOT).length,
      ESCALATED: conversations.filter(c => c.status === ConversationStatus.ESCALATED).length,
      RESOLVED: conversations.filter(c => c.status === ConversationStatus.RESOLVED).length,
    };

    // AI Deflection Rate = (Total - Escalated) / Total * 100
    const resolvedByAI = conversationStatusCounts.RESOLVED + conversationStatusCounts.BOT;
    const aiDeflectionRate = totalConversations > 0 
      ? Math.round((resolvedByAI / totalConversations) * 100) 
      : 100;

    // 3. Fetch agent counts and lists
    const users = await prisma.user.findMany({
      where: { organizationId: orgId },
      select: {
        id: true,
        name: true,
        role: true,
      },
    });

    const agentCount = users.filter(u => u.role === Role.AGENT).length;
    const adminCount = users.filter(u => u.role === Role.ADMIN).length;
    const customerCount = users.filter(u => u.role === Role.CUSTOMER).length;

    // 4. Fetch recent audit logs
    const auditLogs = await prisma.auditLog.findMany({
      where: {
        user: {
          organizationId: orgId,
        },
      },
      include: {
        user: {
          select: { id: true, name: true, email: true, role: true },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 15,
    });

    // 5. Total articles
    const totalArticles = await prisma.article.count({
      where: { organizationId: orgId },
    });

    return NextResponse.json({
      summary: {
        totalTickets,
        ticketStatusCounts,
        ticketPriorityCounts,
        totalConversations,
        conversationStatusCounts,
        aiDeflectionRate,
        totalArticles,
        users: {
          total: users.length,
          agents: agentCount,
          admins: adminCount,
          customers: customerCount,
        },
      },
      auditLogs: auditLogs.map(log => ({
        id: log.id,
        action: log.action,
        details: JSON.parse(log.details),
        createdAt: log.createdAt,
        user: log.user,
      })),
    });
  } catch (error) {
    console.error("[Analytics GET Error]:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
