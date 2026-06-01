import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/db";
import { getUserFromRequest } from "@/lib/auth";
import { logAction } from "@/lib/audit";
import { ConversationStatus, TicketStatus, TicketPriority, SenderType, Role } from "@prisma/client";

const escalateSchema = z.object({
  conversationId: z.string().uuid("Invalid conversation ID"),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const validatedData = escalateSchema.parse(body);

    const payload = getUserFromRequest(req);

    // Fetch conversation with recent messages for ticket description
    const conversation = await prisma.conversation.findUnique({
      where: { id: validatedData.conversationId },
      include: {
        messages: {
          orderBy: { createdAt: "desc" },
          take: 5,
        },
      },
    });

    if (!conversation) {
      return NextResponse.json({ error: "Conversation not found" }, { status: 404 });
    }

    if (conversation.status === ConversationStatus.ESCALATED) {
      return NextResponse.json({ error: "Conversation already escalated" }, { status: 400 });
    }

    // Extract issue from history
    const userMessages = conversation.messages.filter(m => m.senderType === SenderType.USER);
    const lastUserMessage = userMessages[0]?.content || "No user message content available";
    const ticketDescription = `Escalated from Live AI Chat.\n\nRecent User Queries:\n${userMessages.reverse().map(m => `- ${m.content}`).join("\n")}`;

    // Get or Create escalation user if session is guest (anonymous)
    let customerId = conversation.customerId;
    if (!customerId) {
      // Find or create a default "Guest Support User" for this organization
      const guestEmail = `guest-${conversation.customerSessionId}@anonymous.helpdesk`;
      let guestUser = await prisma.user.findUnique({
        where: { email: guestEmail },
      });

      if (!guestUser) {
        guestUser = await prisma.user.create({
          data: {
            name: "Guest Customer",
            email: guestEmail,
            password: "anonymous-guest-user-password-hash",
            role: Role.CUSTOMER,
            organizationId: conversation.organizationId,
          },
        });
      }
      customerId = guestUser.id;

      // Update conversation with this customerId
      await prisma.conversation.update({
        where: { id: conversation.id },
        data: { customerId: guestUser.id },
      });
    }

    // 1. Create a support ticket
    const ticket = await prisma.ticket.create({
      data: {
        subject: `Live Chat Escalation [${conversation.id.substring(0, 8)}]`,
        description: ticketDescription,
        priority: TicketPriority.HIGH,
        status: TicketStatus.OPEN,
        organizationId: conversation.organizationId,
        customerId,
      },
    });

    // 2. Link conversation to ticket: Wait! Our conversation model doesn't have a ticketId directly, but we can write a system message containing the ticket link, or we can update conversation.
    // Actually, we can add a SYSTEM message to the conversation
    const systemMessage = await prisma.message.create({
      data: {
        content: `System: Conversation escalated to human support. Ticket #${ticket.id.substring(0, 8)} has been created. A support agent will review your chat history and reply shortly.`,
        conversationId: conversation.id,
        senderType: SenderType.SYSTEM,
      },
    });

    // 3. Update Conversation status
    const updatedConversation = await prisma.conversation.update({
      where: { id: conversation.id },
      data: {
        status: ConversationStatus.ESCALATED,
        updatedAt: new Date(),
      },
    });

    // Write audit log
    await logAction(payload?.userId || customerId, "CHAT_ESCALATED", {
      conversationId: conversation.id,
      ticketId: ticket.id,
      organizationId: conversation.organizationId,
    });

    return NextResponse.json({
      message: "Conversation escalated and ticket created",
      conversation: updatedConversation,
      ticket,
      systemMessage,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0].message }, { status: 400 });
    }
    console.error("[Chat Escalation Error]:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
