# AI HelpDesk - Intelligent Customer Support Platform

AI HelpDesk is a premium, modern, customer support platform that blends semantic knowledge base search, conversational AI (RAG), traditional ticketing workflows, and seamless human-agent escalation into a single cohesive interface. Built for multi-tenant enterprise operations, organizations can upload documentation and allow customers to get instant AI-generated responses grounded in their docs.

By default, the project runs on **SQLite** out of the box for zero-dependency local development (no Docker or local Postgres setup required), but is fully configured for a simple toggle to a production-grade **PostgreSQL + pgvector** database.

---

## 🚀 Key Features

- **AI Support Assistant (RAG)**: Chat assistant with vector search querying custom documentation.
- **Knowledge Base Management**: Structured article workspace for agents and admins to manage documents, triggering real-time OpenAI embedding vectors (`text-embedding-3-small`) and storing them in the database.
- **Ticket Management**: Queue management for issues including priority (`LOW`, `MEDIUM`, `HIGH`) and status (`OPEN`, `IN_PROGRESS`, `RESOLVED`).
- **Human Agent Escalation**: Live-chat session conversion to high-priority support tickets, alerting the human agent queue instantly.
- **Role-Based Access Control (RBAC)**: Distinct permissions for `CUSTOMER`, `AGENT`, and `ADMIN` users.
- **Analytics Dashboard**: Interactive command center displaying deflection rates, ticketing workloads, article volume, and agent performance.
- **System Audit Logs**: Traceable database logs documenting logins, ticket creation, edits, and deletions.
- **Multi-Tenant Ready**: Designed to associate users, articles, tickets, and conversations with distinct `Organization` workspaces.

---

## 🛠️ Technology Stack

- **Framework**: [Next.js (App Router)](https://nextjs.org/) (React 19, TypeScript)
- **Database**: SQLite (Local development default) or [PostgreSQL](https://www.postgresql.org/) with [pgvector](https://github.com/pgvector/pgvector) extension (Production option)
- **Caching & Sessions**: [Redis](https://redis.io/) (resilient client falling back to memory-store if unavailable)
- **AI Integrations**: [OpenAI API](https://openai.com/) (GPT-4o-mini & embeddings)
- **ORM**: [Prisma 7](https://www.prisma.io/) (utilizing modern TypeScript database config adapters)
- **Styling**: Premium custom Vanilla CSS (dark mode, glassmorphism, responsive grids, micro-animations)
- **Containerization**: Docker & Docker Compose
- **CI Pipeline**: GitHub Actions

---

## 📂 Project Architecture

```
ai-helpdesk/
├── .github/workflows/
│   └── ci.yml             # GitHub Actions CI pipeline
├── prisma/
│   ├── schema.prisma      # Database schema (SQLite / PostgreSQL)
│   └── seed.ts            # Seed script (populates org, users, articles, tickets)
├── src/
│   ├── app/
│   │   ├── api/           # Backend REST API endpoints
│   │   │   ├── analytics/ # Dashboard stats & audit logs
│   │   │   ├── articles/  # Knowledge base management with vectors
│   │   │   ├── auth/      # Register, Login, Me (JWT / cookies)
│   │   │   ├── chat/      # AI Chat, message ingestion, RAG search & escalation
│   │   │   └── tickets/   # Support ticketing & messaging threads
│   │   ├── globals.css    # Premium CSS design tokens & animations
│   │   ├── layout.tsx     # Next.js Root Layout
│   │   ├── page.css       # Core layout styles
│   │   └── page.tsx       # Live HelpDesk simulator dashboard
│   ├── lib/
│   │   ├── audit.ts       # Database audit log writer
│   │   ├── auth.ts        # JWT and bcrypt hashing utilities
│   │   ├── db.ts          # Prisma Client singleton (automatically loads SQLite or Pg adapter)
│   │   ├── openai.ts      # Vector embedding generator & RAG search
│   │   └── redis.ts       # Cache and rate limit helper with fallback
├── Dockerfile             # Multi-stage production Docker image
├── docker-compose.yml     # local postgres-pgvector, redis, and next-app services
├── prisma.config.ts       # Prisma 7 database configuration
└── package.json           # Scripts & node packages
```

---

## 🧠 How the Project Works (Under the Hood)

### 1. The RAG Flow (Retrieval-Augmented Generation)
* When a user queries the AI chat interface, the system generates a 1536-dimensional vector embedding of the query text using OpenAI's `text-embedding-3-small` model.
* It then queries the `Article` database table to find articles belonging to the same organization that have the closest cosine distance to the query vector.
* The system injects the matching article contents as contextual information alongside the conversation history into a system prompt.
* OpenAI's `gpt-4o-mini` model parses the prompt and generates an answer strictly grounded in the knowledge base.
* **Resiliency Fallback**: If the OpenAI key is missing or set to `mock`, the system runs in **Offline Mode** with pre-defined simulated responses so that the UI can still be fully tested without a live key.

### 2. Multi-Tenant Organization Isolation
Every user, article, ticket, and conversation is foreign-keyed to an `Organization`. The APIs extract the active tenant/organization identifier from the authenticated user session (verified via HTTP-only JWT cookies) to filter database queries, preventing cross-tenant leakage.

### 3. Resilience and Fallbacks
The backend is designed for high availability:
* **Redis Caching**: Caches user sessions and rate limits requests. If your local Redis server is missing, it dynamically falls back to an in-memory storage driver, keeping the app alive without errors.
* **Database Driver Adapters**: Uses Prisma 7 driver adapters (`@prisma/adapter-pg` and `@prisma/adapter-better-sqlite3`) to enable highly efficient query executions.

---

## 🔄 Database Configuration: SQLite vs. PostgreSQL (pgvector)

This codebase features a **dual-driver model** in `src/lib/db.ts` that dynamically connects using the correct database engine based on the `DATABASE_URL` prefix.

### Option A: Using SQLite (Default / Zero-Config Local Setup)
* **How it works**: Embedding vectors are stored as stringified JSON arrays in a text field. Similarity search is calculated in-memory in JavaScript using dot products (which is mathematically identical to cosine similarity because OpenAI vectors are already normalized).
* **Setup**:
  1. Set your `DATABASE_URL` in `.env`:
     ```ini
     DATABASE_URL="file:./dev.db"
     ```
  2. Configure `schema.prisma`:
     ```prisma
     datasource db {
       provider = "sqlite"
     }
     ```
  3. Run setup commands:
     ```bash
     npm install
     npx prisma generate
     npx prisma db push
     npx prisma db seed
     ```

### Option B: Using PostgreSQL + pgvector (Production-Grade Setup)
* **How it works**: Embedding vectors are stored as native `vector(1536)` types. Similarity search runs at the database query level using the native cosine distance operator (`<=>`) for maximum performance.
* **Setup**:
  1. Set your `DATABASE_URL` in `.env` to your PostgreSQL database (e.g. Neon.tech, Supabase, or local):
     ```ini
     DATABASE_URL="postgresql://username:password@localhost:5432/ai_helpdesk?schema=public"
     ```
  2. Configure `prisma/schema.prisma`:
     * Change provider to `"postgresql"`.
     * Update the `embedding` column on the `Article` model to the PostgreSQL native type:
       ```prisma
       datasource db {
         provider = "postgresql"
       }

       model Article {
         ...
         embedding Unsupported("vector(1536)")?
         ...
       }
       ```
  3. Ensure pgvector is enabled on your PostgreSQL database (e.g. `CREATE EXTENSION IF NOT EXISTS vector;`).
  4. Run setup commands:
     ```bash
     npm install
     npx prisma generate
     npx prisma db push
     npx prisma db seed
     ```

---

## ⚙️ Setup & Installation

### Option 1: Running with Docker (PostgreSQL + pgvector)

1. Make sure you have **Docker** and **Docker Compose** installed.
2. Update `prisma/schema.prisma` for PostgreSQL + `pgvector` as shown in **Option B** above (`provider = "postgresql"` and `embedding Unsupported("vector(1536)")?`).
3. Duplicate `.env.example` as `.env` and fill in your `OPENAI_API_KEY` (or `"mock"`) and `JWT_SECRET`:
   ```bash
   cp .env.example .env
   ```
4. Run the following command:
   ```bash
   docker-compose up --build
   ```
5. Push the schema and seed the PostgreSQL database (in another terminal):
   ```bash
   npx prisma db push
   npx prisma db seed
   ```
6. Access the web app at [http://localhost:3000](http://localhost:3000).

### Option 2: Running Locally (Zero-Config SQLite)

#### 1. Clone & install dependencies
```bash
git clone <your-repo-url>
cd ai-helpdesk
npm install
```

#### 2. Set environment variables
Copy `.env.example` to `.env`:
```bash
cp .env.example .env
```
By default, `.env.example` is pre-configured for **SQLite** and **Offline AI Mode** (`OPENAI_API_KEY="mock"`). Replace `OPENAI_API_KEY` with a real OpenAI key if you want live GPT-4o-mini + embedding calls, and `REDIS_URL` is optional (falls back to in-memory storage if Redis is not running):
```ini
DATABASE_URL="file:./dev.db"
REDIS_URL="redis://localhost:6379"
OPENAI_API_KEY="mock"
JWT_SECRET="secure-session-key"
NEXT_PUBLIC_APP_URL="http://localhost:3000"
```

#### 3. Run database setup & seed
```bash
# Generate the Prisma client types
npx prisma generate

# Push schema changes to database
npx prisma db push

# Seed data (Creates Acme Support Org, Admin, Agent, Customer, Articles, and Tickets)
npx prisma db seed
```

#### 4. Start development server
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## 🧪 Simulation Console

The home page includes a **Helpdesk Simulator Console** at the top of the screen. This allows you to instantly switch identities to test the full customer/agent/admin workspace experience (all seeded accounts use password `password123`):

1. **Guest**: Type questions to test the AI support bot. If you ask something covered in the seeded articles (e.g. *What is your return policy?*), the AI will fetch the document using vector similarity and respond based on it. Click **Escalate to Agent** to place the conversation in the human queue.
2. **Charlie (Customer)**: Logs in as `customer@acme.com`. View your active tickets, submit new tickets, and interact with the AI assistant.
3. **Bob (Agent)**: Logs in as `agent@acme.com`. Access the Ticket Inbox. Claim tickets, reply to customer threads, change ticket status, and read through the Knowledge Base articles.
4. **Alice (Admin)**: Logs in as `admin@acme.com`. Access the Analytics Dashboard, view the System Audit Logs, and manage the Knowledge Base (creating or deleting articles, which automatically generates vectors).
