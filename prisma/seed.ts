import { PrismaClient, Role, TicketStatus, TicketPriority } from "@prisma/client";
import prisma from "../src/lib/db";
import bcrypt from "bcryptjs";

function hashPassword(password: string): string {
  const salt = bcrypt.genSaltSync(10);
  return bcrypt.hashSync(password, salt);
}

async function main() {
  console.log("Seeding database...");

  // 1. Create Organization
  const org = await prisma.organization.create({
    data: {
      name: "Acme Support Corporation",
    },
  });
  console.log(`Created organization: ${org.name} (${org.id})`);

  // 2. Create Users
  const passwordHash = hashPassword("password123");

  const admin = await prisma.user.create({
    data: {
      name: "Alice Admin",
      email: "admin@acme.com",
      password: passwordHash,
      role: Role.ADMIN,
      organizationId: org.id,
    },
  });
  console.log(`Created Admin: ${admin.email}`);

  const agent = await prisma.user.create({
    data: {
      name: "Bob Agent",
      email: "agent@acme.com",
      password: passwordHash,
      role: Role.AGENT,
      organizationId: org.id,
    },
  });
  console.log(`Created Agent: ${agent.email}`);

  const customer = await prisma.user.create({
    data: {
      name: "Charlie Customer",
      email: "customer@acme.com",
      password: passwordHash,
      role: Role.CUSTOMER,
      organizationId: org.id,
    },
  });
  console.log(`Created Customer: ${customer.email}`);

  // 3. Create Articles (Knowledge Base)
  const articlesData = [
    {
      title: "Getting Started with Acme Corp Services",
      content: "Welcome to Acme Corp! To get started, log in to your dashboard and complete your user profile. Our platform offers ticket tracking, instant chat assistance, and detailed documentation. If you need immediate human help, click 'Escalate to Agent'. We are committed to rendering top tier support.",
    },
    {
      title: "Subscription Returns and Refund Policy",
      content: "Acme Corp offers a 30-day money-back guarantee on all premium subscription plans. If you are unsatisfied with your plan, you can request a full refund within 30 days of purchase by submitting a support ticket. Refunds are processed within 5-7 business days back to your original payment method.",
    },
    {
      title: "Resetting Your Account Password",
      content: "To reset your password, click 'Forgot Password' on the login screen, enter your registered email address, and follow the link sent to your inbox. Passwords must be at least 8 characters long, contain at least one uppercase letter, and at least one special character.",
    },
    {
      title: "Docker Container Setup Instructions",
      content: "To start the local environment using Docker, make sure Docker Desktop is installed. Run the command: 'docker-compose up --build'. This command starts three services: PostgreSQL database with pgvector, Redis caching layer, and the Next.js application. Access the frontend app at http://localhost:3000.",
    },
  ];

  for (const art of articlesData) {
    const createdArt = await prisma.article.create({
      data: {
        title: art.title,
        content: art.content,
        organizationId: org.id,
      },
    });

    // Generate simulated vector (1536 size) for seeding
    const vector = new Array(1536).fill(0).map(() => Math.random() - 0.5);
    const magnitude = Math.sqrt(vector.reduce((sum, val) => sum + val * val, 0));
    const normalized = vector.map(val => val / magnitude);
    const connectionString = process.env.DATABASE_URL || "";
    const isSqlite = connectionString.startsWith("file:") || connectionString.includes(".db");

    // Apply pgvector or SQLite JSON upload
    try {
      if (isSqlite) {
        await prisma.article.update({
          where: { id: createdArt.id },
          data: { embedding: JSON.stringify(normalized) },
        });
        console.log(`Created and vectorized Article (SQLite): "${art.title}"`);
      } else {
        const vectorString = `[${normalized.join(",")}]`;
        await prisma.$executeRawUnsafe(
          `UPDATE "Article" SET embedding = $1::vector WHERE id = $2`,
          vectorString,
          createdArt.id
        );
        console.log(`Created and vectorized Article: "${art.title}"`);
      }
    } catch (e) {
      console.warn(`Created Article: "${art.title}" but vector attachment failed:`, e);
    }
  }

  // 4. Create Support Tickets
  const ticket1 = await prisma.ticket.create({
    data: {
      subject: "Billing issue: Charged twice this month",
      description: "Hi, I checked my bank statement and noticed I was billed twice for my premium plan. Please refund the duplicate transaction. Thanks!",
      priority: TicketPriority.HIGH,
      status: TicketStatus.OPEN,
      organizationId: org.id,
      customerId: customer.id,
    },
  });
  console.log(`Created ticket: ${ticket1.subject}`);

  const ticket2 = await prisma.ticket.create({
    data: {
      subject: "API Integration latency questions",
      description: "We are observing high latencies (above 2.5 seconds) on the RAG embedding search endpoints. Do you have a cache policy we should configure?",
      priority: TicketPriority.MEDIUM,
      status: TicketStatus.IN_PROGRESS,
      organizationId: org.id,
      customerId: customer.id,
      agentId: agent.id,
    },
  });
  console.log(`Created ticket: ${ticket2.subject}`);

  // Create message threads for ticket2
  await prisma.message.createMany({
    data: [
      {
        content: "We are observing high latencies (above 2.5 seconds) on the RAG embedding search endpoints.",
        ticketId: ticket2.id,
        senderId: customer.id,
        senderType: "USER",
      },
      {
        content: "Hi Charlie, I am investigating this. We recommend configuring Redis caching on the embedding endpoints. Let me check our logs.",
        ticketId: ticket2.id,
        senderId: agent.id,
        senderType: "USER",
      },
    ],
  });

  console.log("Database seeded successfully!");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
