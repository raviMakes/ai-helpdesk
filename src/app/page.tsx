"use client";

import React, { useState, useEffect, useRef } from "react";
import { 
  Bot, 
  User, 
  Shield, 
  Headphones, 
  Sparkles, 
  Ticket, 
  FileText, 
  Activity, 
  LogOut, 
  Send, 
  Plus, 
  Search, 
  CheckCircle, 
  Clock, 
  AlertTriangle, 
  TrendingUp, 
  Layers, 
  UserCheck, 
  RefreshCw, 
  Trash2,
  Lock,
  ChevronRight,
  BookOpen
} from "lucide-react";
import "./page.css";

type Role = "GUEST" | "CUSTOMER" | "AGENT" | "ADMIN";
type Tab = "CHAT" | "TICKETS" | "KNOWLEDGE" | "ANALYTICS" | "AUDIT";

interface UserProfile {
  id: string;
  name: string;
  email: string;
  role: string;
  organizationId: string;
  organization?: { id: string; name: string };
}

interface ChatMessage {
  id: string;
  content: string;
  senderType: "USER" | "AI" | "SYSTEM";
  createdAt: string;
  sender?: { name: string; role: string };
}

interface Conversation {
  id: string;
  status: "BOT" | "ESCALATED" | "RESOLVED";
  updatedAt: string;
  messages: ChatMessage[];
}

interface TicketModel {
  id: string;
  subject: string;
  description: string;
  status: "OPEN" | "IN_PROGRESS" | "RESOLVED";
  priority: "LOW" | "MEDIUM" | "HIGH";
  createdAt: string;
  customer: { id: string; name: string; email: string };
  agent?: { id: string; name: string; email: string } | null;
  messages?: ChatMessage[];
}

interface ArticleModel {
  id: string;
  title: string;
  content: string;
  createdAt: string;
}

interface AuditLogModel {
  id: string;
  action: string;
  details: Record<string, any>;
  createdAt: string;
  user?: { name: string; email: string; role: string } | null;
}

interface AnalyticsData {
  summary: {
    totalTickets: number;
    ticketStatusCounts: { OPEN: number; IN_PROGRESS: number; RESOLVED: number };
    ticketPriorityCounts: { LOW: number; MEDIUM: number; HIGH: number };
    totalConversations: number;
    conversationStatusCounts: { BOT: number; ESCALATED: number; RESOLVED: number };
    aiDeflectionRate: number;
    totalArticles: number;
    users: { total: number; agents: number; admins: number; customers: number };
  };
  auditLogs: AuditLogModel[];
}

export default function Home() {
  // --- STATE ---
  const [role, setRole] = useState<Role>("GUEST");
  const [activeTab, setActiveTab] = useState<Tab>("CHAT");
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [sessionId, setSessionId] = useState<string>("");
  const [isLoading, setIsLoading] = useState<boolean>(false);

  // Chat States
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeChat, setActiveChat] = useState<Conversation | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState<string>("");
  const [isGenerating, setIsGenerating] = useState<boolean>(false);

  // Ticket States
  const [tickets, setTickets] = useState<TicketModel[]>([]);
  const [activeTicket, setActiveTicket] = useState<TicketModel | null>(null);
  const [ticketMessages, setTicketMessages] = useState<ChatMessage[]>([]);
  const [ticketReplyInput, setTicketReplyInput] = useState<string>("");
  const [ticketFilterStatus, setTicketFilterStatus] = useState<string>("");
  const [isCreatingTicket, setIsCreatingTicket] = useState<boolean>(false);
  const [newTicketSubject, setNewTicketSubject] = useState<string>("");
  const [newTicketDesc, setNewTicketDesc] = useState<string>("");
  const [newTicketPriority, setNewTicketPriority] = useState<"LOW" | "MEDIUM" | "HIGH">("MEDIUM");

  // Knowledge Base States
  const [articles, setArticles] = useState<ArticleModel[]>([]);
  const [articleSearch, setArticleSearch] = useState<string>("");
  const [isCreatingArticle, setIsCreatingArticle] = useState<boolean>(false);
  const [newArticleTitle, setNewArticleTitle] = useState<string>("");
  const [newArticleContent, setNewArticleContent] = useState<string>("");

  // Analytics & Audit States
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null);
  const [analyticsLoading, setAnalyticsLoading] = useState<boolean>(false);

  // Orgs for Simulation
  const [orgId, setOrgId] = useState<string>("");

  // Refs for scroll
  const chatEndRef = useRef<HTMLDivElement>(null);
  const ticketEndRef = useRef<HTMLDivElement>(null);

  // --- INITIALIZATION ---
  useEffect(() => {
    // Generate a guest session ID on mount
    let id = localStorage.getItem("helpdesk_session_id");
    if (!id) {
      id = "session_" + Math.random().toString(36).substring(2, 15);
      localStorage.setItem("helpdesk_session_id", id);
    }
    setSessionId(id);
    
    // Default organization ID (will fetch/create dynamically or during login)
    // We will bootstrap by doing a check or registering guest
    bootstrapGuest(id);
  }, []);

  // Scroll to bottom of chat/tickets when messages update
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chatMessages, isGenerating]);

  useEffect(() => {
    ticketEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [ticketMessages]);

  // Load correct tabs and details when role switches
  useEffect(() => {
    if (role === "GUEST") {
      setActiveTab("CHAT");
    } else if (role === "CUSTOMER") {
      setActiveTab("CHAT");
      loadCustomerData();
    } else if (role === "AGENT") {
      setActiveTab("TICKETS");
      loadAgentData();
    } else if (role === "ADMIN") {
      setActiveTab("ANALYTICS");
      loadAdminData();
    }
  }, [role]);

  // --- DATA FETCHERS ---
  const bootstrapGuest = async (sessId: string) => {
    setIsLoading(true);
    try {
      // First register/login guest to seed databases if they are empty
      // Let's create an organization first by creating default customer
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Charlie Customer",
          email: "customer@acme.com",
          password: "password123",
          orgName: "Acme Support Corporation",
        }),
      });
      const data = await res.json();
      
      let organizationId = "";
      if (res.status === 200 || res.status === 400) {
        // If 400 user exists, let's login to retrieve the organization ID
        const logRes = await fetch("/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: "customer@acme.com", password: "password123" }),
        });
        const logData = await logRes.json();
        if (logRes.status === 200) {
          organizationId = logData.user.organizationId;
        }
      }

      if (organizationId) {
        setOrgId(organizationId);
        // Load bot chat for guest
        initChat(organizationId, sessId);
      }
    } catch (e) {
      console.error("Bootstrapping guest failed:", e);
    } finally {
      setIsLoading(false);
    }
  };

  const loadCustomerData = async () => {
    loadTickets();
    if (orgId && sessionId) {
      initChat(orgId, sessionId);
    }
  };

  const loadAgentData = async () => {
    loadTickets();
    loadArticles();
  };

  const loadAdminData = async () => {
    loadTickets();
    loadArticles();
    loadAnalytics();
  };

  // --- API HANDLERS ---
  
  // Persona simulation logic (Login mock API calls)
  const handlePersonaSwitch = async (targetRole: Role) => {
    setIsLoading(true);
    try {
      if (targetRole === "GUEST") {
        // Logout user
        await fetch("/api/auth/me", { method: "DELETE" });
        setCurrentUser(null);
        setRole("GUEST");
        if (orgId && sessionId) {
          initChat(orgId, sessionId);
        }
      } else {
        const emailMap = {
          CUSTOMER: "customer@acme.com",
          AGENT: "agent@acme.com",
          ADMIN: "admin@acme.com",
        };
        const email = emailMap[targetRole];

        // Ensure user is registered first (seeding)
        await fetch("/api/auth/register", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: targetRole === "ADMIN" ? "Alice Admin" : targetRole === "AGENT" ? "Bob Agent" : "Charlie Customer",
            email,
            password: "password123",
            role: targetRole,
            orgId: orgId || undefined,
          }),
        });

        // Login API Call
        const res = await fetch("/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, password: "password123" }),
        });

        const data = await res.json();
        if (res.status === 200) {
          setCurrentUser(data.user);
          setOrgId(data.user.organizationId);
          setRole(targetRole);
        } else {
          alert(`Error switching: ${data.error}`);
        }
      }
    } catch (e) {
      console.error(e);
      alert("Error switching personas");
    } finally {
      setIsLoading(false);
    }
  };

  // Chat Initialization
  const initChat = async (organizationId: string, currentSessId: string) => {
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orgId: organizationId, sessionId: currentSessId }),
      });
      const data = await res.json();
      if (res.status === 200 && data.conversation) {
        setActiveChat(data.conversation);
        setChatMessages(data.conversation.messages || []);
      }
    } catch (error) {
      console.error("Error initializing chat:", error);
    }
  };

  // Sending Chat Message
  const handleSendChatMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim() || !activeChat) return;

    const text = chatInput;
    setChatInput("");
    
    // Add user message optimistically
    const optimisticUserMsg: ChatMessage = {
      id: Math.random().toString(),
      content: text,
      senderType: "USER",
      createdAt: new Date().toISOString(),
      sender: currentUser ? { name: currentUser.name, role: currentUser.role } : { name: "Guest", role: "CUSTOMER" }
    };
    setChatMessages(prev => [...prev, optimisticUserMsg]);
    setIsGenerating(true);

    try {
      const res = await fetch("/api/chat/message", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversationId: activeChat.id, content: text }),
      });
      const data = await res.json();
      if (res.status === 200) {
        if (data.aiMessage) {
          setChatMessages(prev => [...prev, data.aiMessage]);
        } else if (data.status === "escalated") {
          // If conversation is escalated, render the auto-receipt
          const systemMsg: ChatMessage = {
            id: Math.random().toString(),
            content: "System: Message received. Our support team has been updated.",
            senderType: "SYSTEM",
            createdAt: new Date().toISOString(),
          };
          setChatMessages(prev => [...prev, systemMsg]);
        }
      }
    } catch (err) {
      console.error(err);
    } finally {
      setIsGenerating(false);
    }
  };

  // Chat Escalation to human agent ticket
  const handleEscalateChat = async () => {
    if (!activeChat) return;
    setIsLoading(true);
    try {
      const res = await fetch("/api/chat/escalate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversationId: activeChat.id }),
      });
      const data = await res.json();
      if (res.status === 200) {
        if (data.systemMessage) {
          setChatMessages(prev => [...prev, data.systemMessage]);
        }
        // Force status update in state
        setActiveChat(prev => prev ? { ...prev, status: "ESCALATED" } : null);
        alert(`Success: Chat escalated. Ticket #${data.ticket.id.substring(0, 8)} created.`);
        // Reload ticket lists if relevant
        if (role !== "GUEST") {
          loadTickets();
        }
      } else {
        alert(data.error || "Failed to escalate");
      }
    } catch (e) {
      console.error(e);
      alert("Error escalating chat");
    } finally {
      setIsLoading(false);
    }
  };

  // Load Ticket List
  const loadTickets = async () => {
    try {
      let url = "/api/tickets";
      if (ticketFilterStatus) {
        url += `?status=${ticketFilterStatus}`;
      }
      const res = await fetch(url);
      const data = await res.json();
      if (res.status === 200) {
        setTickets(data.tickets || []);
      }
    } catch (err) {
      console.error("Error loading tickets:", err);
    }
  };

  // Load Detailed Ticket Chat Thread
  const loadTicketDetail = async (ticket: TicketModel) => {
    setTicketMessages([]);
    setActiveTicket(ticket);
    try {
      const res = await fetch(`/api/tickets/${ticket.id}`);
      const data = await res.json();
      if (res.status === 200 && data.ticket) {
        setActiveTicket(data.ticket);
        setTicketMessages(data.ticket.messages || []);
      }
    } catch (err) {
      console.error(err);
    }
  };

  // Create Support Ticket
  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTicketSubject.trim() || !newTicketDesc.trim()) return;
    setIsLoading(true);

    try {
      const res = await fetch("/api/tickets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subject: newTicketSubject,
          description: newTicketDesc,
          priority: newTicketPriority,
        }),
      });
      const data = await res.json();
      if (res.status === 200) {
        setNewTicketSubject("");
        setNewTicketDesc("");
        setIsCreatingTicket(false);
        loadTickets();
        alert("Ticket created successfully!");
      } else {
        alert(data.error || "Failed to create ticket");
      }
    } catch (err) {
      console.error(err);
      alert("Error creating ticket");
    } finally {
      setIsLoading(false);
    }
  };

  // Post message in ticket thread
  const handleSendTicketMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ticketReplyInput.trim() || !activeTicket) return;

    const text = ticketReplyInput;
    setTicketReplyInput("");

    // Optimistic insert
    const optimisticMsg: ChatMessage = {
      id: Math.random().toString(),
      content: text,
      senderType: "USER",
      createdAt: new Date().toISOString(),
      sender: currentUser ? { name: currentUser.name, role: currentUser.role } : undefined,
    };
    setTicketMessages(prev => [...prev, optimisticMsg]);

    try {
      const res = await fetch(`/api/tickets/${activeTicket.id}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: text }),
      });
      const data = await res.json();
      if (res.status === 200) {
        // Replace with actual database message
        setTicketMessages(prev => prev.map(m => m.id === optimisticMsg.id ? data.chatMessage : m));
        // Refresh ticket header details (might shift status to IN_PROGRESS)
        loadTicketDetail(activeTicket);
        loadTickets();
      }
    } catch (err) {
      console.error(err);
    }
  };

  // Update Ticket (Assign, Resolve)
  const handleUpdateTicketStatus = async (newStatus: "OPEN" | "IN_PROGRESS" | "RESOLVED") => {
    if (!activeTicket) return;
    setIsLoading(true);
    try {
      const res = await fetch(`/api/tickets/${activeTicket.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
      });
      const data = await res.json();
      if (res.status === 200) {
        setActiveTicket(data.ticket);
        loadTickets();
      }
    } catch (e) {
      console.error(e);
    } finally {
      setIsLoading(false);
    }
  };

  // Agent self-assignment
  const handleAssignTicketToMe = async () => {
    if (!activeTicket || !currentUser) return;
    setIsLoading(true);
    try {
      const res = await fetch(`/api/tickets/${activeTicket.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ agentId: currentUser.id, status: "IN_PROGRESS" }),
      });
      const data = await res.json();
      if (res.status === 200) {
        setActiveTicket(data.ticket);
        loadTickets();
      }
    } catch (e) {
      console.error(e);
    } finally {
      setIsLoading(false);
    }
  };

  // Delete Ticket
  const handleDeleteTicket = async (ticketId: string) => {
    if (!confirm("Are you sure you want to delete this ticket?")) return;
    setIsLoading(true);
    try {
      const res = await fetch(`/api/tickets/${ticketId}`, { method: "DELETE" });
      if (res.status === 200) {
        setActiveTicket(null);
        loadTickets();
        alert("Ticket deleted.");
      }
    } catch (e) {
      console.error(e);
    } finally {
      setIsLoading(false);
    }
  };

  // Load Knowledge Base Articles
  const loadArticles = async () => {
    try {
      let url = "/api/articles";
      if (articleSearch) {
        url += `?search=${encodeURIComponent(articleSearch)}`;
      }
      const res = await fetch(url);
      const data = await res.json();
      if (res.status === 200) {
        setArticles(data.articles || []);
      }
    } catch (err) {
      console.error(err);
    }
  };

  // Create Knowledge Base Article (generates pgvector embeddings)
  const handleCreateArticle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newArticleTitle.trim() || !newArticleContent.trim()) return;
    setIsLoading(true);

    try {
      const res = await fetch("/api/articles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: newArticleTitle, content: newArticleContent }),
      });
      const data = await res.json();
      if (res.status === 200) {
        setNewArticleTitle("");
        setNewArticleContent("");
        setIsCreatingArticle(false);
        loadArticles();
        alert("Article added! AI Vector embeddings computed & synchronized.");
      } else {
        alert(data.error || "Failed to add article");
      }
    } catch (err) {
      console.error(err);
      alert("Error adding article");
    } finally {
      setIsLoading(false);
    }
  };

  // Delete Knowledge Base Article
  const handleDeleteArticle = async (artId: string) => {
    if (!confirm("Are you sure you want to delete this article from the Knowledge Base?")) return;
    setIsLoading(true);
    try {
      const res = await fetch(`/api/articles/${artId}`, { method: "DELETE" });
      if (res.status === 200) {
        loadArticles();
        alert("Article deleted.");
      }
    } catch (e) {
      console.error(e);
    } finally {
      setIsLoading(false);
    }
  };

  // Load Analytics Data & Audit Logs
  const loadAnalytics = async () => {
    setAnalyticsLoading(true);
    try {
      const res = await fetch("/api/analytics");
      const data = await res.json();
      if (res.status === 200) {
        setAnalytics(data);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setAnalyticsLoading(false);
    }
  };

  // --- RENDER HELPERS ---
  const formatTime = (isoString: string) => {
    try {
      const d = new Date(isoString);
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch (e) {
      return "";
    }
  };

  const formatDate = (isoString: string) => {
    try {
      const d = new Date(isoString);
      return d.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
    } catch (e) {
      return "";
    }
  };

  return (
    <div className="app-container">
      {/* 1. DEMO PERSONA SWITCHER BAR */}
      <div className="demo-bar">
        <div className="logo-section">
          <Sparkles size={16} className="pulse-glow" style={{ color: "var(--accent-secondary)" }} />
          <span className="demo-title">Helpdesk Simulator Console</span>
        </div>
        <div className="persona-buttons">
          <button 
            className={`persona-btn ${role === "GUEST" ? "active" : ""}`}
            onClick={() => handlePersonaSwitch("GUEST")}
          >
            <Bot size={14} /> Guest (AI Bot Chat)
          </button>
          <button 
            className={`persona-btn ${role === "CUSTOMER" ? "active" : ""}`}
            onClick={() => handlePersonaSwitch("CUSTOMER")}
          >
            <User size={14} /> Charlie (Customer)
          </button>
          <button 
            className={`persona-btn ${role === "AGENT" ? "active" : ""}`}
            onClick={() => handlePersonaSwitch("AGENT")}
          >
            <Headphones size={14} /> Bob (Agent)
          </button>
          <button 
            className={`persona-btn ${role === "ADMIN" ? "active" : ""}`}
            onClick={() => handlePersonaSwitch("ADMIN")}
          >
            <Shield size={14} /> Alice (Admin)
          </button>
        </div>
      </div>

      {/* 2. NAVIGATION BAR */}
      <nav className="main-nav">
        <div className="logo-section">
          <div className="logo-dot" />
          <h1 className="logo-text">AI HELPDESK</h1>
        </div>

        <div className="nav-tabs">
          {role === "GUEST" && (
            <button className="nav-tab active"><Bot size={16} /> AI Chatbot</button>
          )}
          {role === "CUSTOMER" && (
            <>
              <button 
                className={`nav-tab ${activeTab === "CHAT" ? "active" : ""}`}
                onClick={() => setActiveTab("CHAT")}
              >
                <Bot size={16} /> AI Assistant
              </button>
              <button 
                className={`nav-tab ${activeTab === "TICKETS" ? "active" : ""}`}
                onClick={() => setActiveTab("TICKETS")}
              >
                <Ticket size={16} /> My Tickets
              </button>
            </>
          )}
          {role === "AGENT" && (
            <>
              <button 
                className={`nav-tab ${activeTab === "TICKETS" ? "active" : ""}`}
                onClick={() => setActiveTab("TICKETS")}
              >
                <Ticket size={16} /> Ticket Inbox
              </button>
              <button 
                className={`nav-tab ${activeTab === "KNOWLEDGE" ? "active" : ""}`}
                onClick={() => setActiveTab("KNOWLEDGE")}
              >
                <BookOpen size={16} /> Knowledge Base
              </button>
            </>
          )}
          {role === "ADMIN" && (
            <>
              <button 
                className={`nav-tab ${activeTab === "ANALYTICS" ? "active" : ""}`}
                onClick={() => setActiveTab("ANALYTICS")}
              >
                <Activity size={16} /> Analytics
              </button>
              <button 
                className={`nav-tab ${activeTab === "TICKETS" ? "active" : ""}`}
                onClick={() => setActiveTab("TICKETS")}
              >
                <Ticket size={16} /> Tickets
              </button>
              <button 
                className={`nav-tab ${activeTab === "KNOWLEDGE" ? "active" : ""}`}
                onClick={() => setActiveTab("KNOWLEDGE")}
              >
                <BookOpen size={16} /> Knowledge Base
              </button>
              <button 
                className={`nav-tab ${activeTab === "AUDIT" ? "active" : ""}`}
                onClick={() => setActiveTab("AUDIT")}
              >
                <Layers size={16} /> Audit Logs
              </button>
            </>
          )}
        </div>

        <div className="user-section">
          {isLoading ? (
            <div className="loader-spinner" />
          ) : currentUser ? (
            <div className="user-badge">
              <div className="user-avatar">{currentUser.name[0]}</div>
              <span>{currentUser.name} ({currentUser.role})</span>
            </div>
          ) : (
            <div className="user-badge" style={{ color: "var(--accent-secondary)" }}>
              <Bot size={14} /> Anonymous Session
            </div>
          )}
        </div>
      </nav>

      {/* 3. MAIN WORKSPACE */}
      <main className="workspace">
        
        {/* ==================== TAB 1: AI CHAT ASSISTANT ==================== */}
        {activeTab === "CHAT" && (
          <div className="chat-container">
            {/* Sidebar detailing organizational status */}
            <div className="glass-card chat-sidebar">
              <h3 style={{ fontSize: "1rem", marginBottom: "0.5rem", color: "var(--text-primary)" }}>Instant Support AI</h3>
              <p style={{ fontSize: "0.8rem", color: "var(--text-secondary)", lineHeight: "1.4" }}>
                Welcome to our AI Chat assistant. Organizations can upload documentation so customers receive instant AI responses powered by <strong>pgvector RAG Search</strong>.
              </p>
              
              <div className="info-section" style={{ marginTop: "1rem" }}>
                <h4>Active Session Context</h4>
                <div className="info-row">
                  <span>Session:</span>
                  <span style={{ fontFamily: "monospace", fontSize: "0.75rem" }}>{sessionId.substring(0, 10)}...</span>
                </div>
                <div className="info-row">
                  <span>Tenant Org:</span>
                  <span>{currentUser?.organization?.name || "Acme Support"}</span>
                </div>
                <div className="info-row">
                  <span>AI Engine:</span>
                  <span style={{ color: "var(--accent-secondary)", fontWeight: 600 }}>GPT-4o RAG</span>
                </div>
              </div>

              {activeChat && activeChat.status === "BOT" ? (
                <button className="btn btn-secondary pulse-glow" onClick={handleEscalateChat} style={{ width: "100%", marginTop: "auto" }}>
                  <Headphones size={14} /> Escalate to Agent
                </button>
              ) : activeChat?.status === "ESCALATED" ? (
                <div className="badge badge-progress" style={{ width: "100%", justifyContent: "center", padding: "0.5rem 0", marginTop: "auto" }}>
                  Escalated to human queue
                </div>
              ) : null}
            </div>

            {/* Chat Conversation window */}
            <div className="glass-card chat-window">
              <div className="chat-header">
                <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                  <Bot size={18} style={{ color: "var(--accent-primary)" }} />
                  <div>
                    <h4 style={{ fontSize: "0.95rem" }}>Customer Service Copilot</h4>
                    <span style={{ fontSize: "0.75rem", color: "var(--accent-success)", display: "flex", alignItems: "center", gap: "3px" }}>
                      <span style={{ width: "6px", height: "6px", borderRadius: "50%", background: "var(--accent-success)" }} /> Online
                    </span>
                  </div>
                </div>
                {activeChat?.status === "ESCALATED" && (
                  <span className="badge badge-progress">Escalated</span>
                )}
              </div>

              <div className="chat-messages">
                <div className="chat-bubble ai">
                  Hello! I'm your AI customer support assistant. How can I help you today? You can ask questions about our returns policy, setup details, or password resets.
                </div>

                {chatMessages.map((msg) => (
                  <div 
                    key={msg.id} 
                    className={`chat-bubble ${msg.senderType === "USER" ? "user" : msg.senderType === "SYSTEM" ? "system" : "ai"}`}
                  >
                    {msg.senderType === "SYSTEM" ? (
                      msg.content
                    ) : (
                      <>
                        <div style={{ whiteSpace: "pre-wrap" }}>{msg.content}</div>
                        <div style={{ fontSize: "0.7rem", marginTop: "0.4rem", opacity: 0.6, textAlign: msg.senderType === "USER" ? "right" : "left" }}>
                          {formatTime(msg.createdAt)}
                        </div>
                      </>
                    )}
                  </div>
                ))}

                {isGenerating && (
                  <div className="chat-bubble ai" style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                    <div className="loader-spinner" style={{ width: "12px", height: "12px" }} />
                    <span>AI is searching Knowledge Base & typing...</span>
                  </div>
                )}
                <div ref={chatEndRef} />
              </div>

              <form onSubmit={handleSendChatMessage} className="chat-input-area">
                <input 
                  type="text" 
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Ask a question..."
                  className="chat-input"
                  disabled={isGenerating || activeChat?.status === "RESOLVED"}
                />
                <button type="submit" className="btn" disabled={isGenerating || !chatInput.trim() || activeChat?.status === "RESOLVED"}>
                  <Send size={14} /> Send
                </button>
              </form>
            </div>
          </div>
        )}

        {/* ==================== TAB 2: TICKET MANAGEMENT ==================== */}
        {activeTab === "TICKETS" && (
          <div className="ticket-layout">
            
            {/* Left Panel: Ticket List */}
            <div className="ticket-list-panel">
              <div className="glass-card" style={{ padding: "1.25rem" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem" }}>
                  <h3 style={{ fontSize: "1.1rem" }}>
                    {role === "CUSTOMER" ? "My Support Tickets" : "Organization Ticket Queue"}
                  </h3>
                  <div style={{ display: "flex", gap: "0.5rem" }}>
                    {role === "CUSTOMER" && (
                      <button className="btn btn-secondary" onClick={() => setIsCreatingTicket(true)} style={{ padding: "0.4rem 0.8rem", fontSize: "0.8rem" }}>
                        <Plus size={14} /> New Ticket
                      </button>
                    )}
                    <button className="btn btn-secondary" onClick={loadTickets} style={{ padding: "0.4rem", borderRadius: "6px" }}>
                      <RefreshCw size={14} />
                    </button>
                  </div>
                </div>

                <div style={{ display: "flex", gap: "0.5rem", marginBottom: "1rem" }}>
                  <select 
                    value={ticketFilterStatus} 
                    onChange={(e) => { setTicketFilterStatus(e.target.value); setTimeout(loadTickets, 50); }}
                    className="form-select"
                    style={{ flex: 1, padding: "0.4rem 0.8rem", fontSize: "0.8rem" }}
                  >
                    <option value="">All Statuses</option>
                    <option value="OPEN">Open</option>
                    <option value="IN_PROGRESS">In Progress</option>
                    <option value="RESOLVED">Resolved</option>
                  </select>
                </div>

                {/* Ticket items */}
                {tickets.length === 0 ? (
                  <div className="empty-state">
                    <Ticket size={24} style={{ opacity: 0.3 }} />
                    <p style={{ fontSize: "0.85rem" }}>No tickets found matching current criteria.</p>
                  </div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
                    {tickets.map((ticket) => (
                      <div 
                        key={ticket.id} 
                        onClick={() => loadTicketDetail(ticket)}
                        className="glass-card ticket-item"
                        style={{ 
                          borderColor: activeTicket?.id === ticket.id ? "var(--accent-primary)" : "var(--border-subtle)",
                          background: activeTicket?.id === ticket.id ? "rgba(99, 102, 241, 0.05)" : "var(--bg-card)"
                        }}
                      >
                        <div className="ticket-info">
                          <h4 style={{ fontSize: "0.95rem", fontWeight: 600 }}>{ticket.subject}</h4>
                          <div className="ticket-meta">
                            <span>ID: #{ticket.id.substring(0, 8)}</span>
                            <div className="ticket-meta-dot" />
                            <span>By: {ticket.customer.name}</span>
                            <div className="ticket-meta-dot" />
                            <span>{formatDate(ticket.createdAt)}</span>
                          </div>
                        </div>
                        <div style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
                          <span className={`badge ${ticket.priority === "HIGH" ? "badge-priority-high" : ticket.priority === "MEDIUM" ? "badge-priority-medium" : "badge-priority-low"}`}>
                            {ticket.priority}
                          </span>
                          <span className={`badge ${ticket.status === "OPEN" ? "badge-open" : ticket.status === "IN_PROGRESS" ? "badge-progress" : "badge-resolved"}`}>
                            {ticket.status.replace("_", " ")}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Right Panel: Selected Ticket Workspace */}
            <div className="ticket-details-panel">
              {activeTicket ? (
                <div className="glass-card ticket-workspace">
                  
                  {/* Workspace Header */}
                  <div className="chat-header" style={{ padding: "1.25rem 1.5rem" }}>
                    <div>
                      <h3 style={{ fontSize: "1.05rem" }}>{activeTicket.subject}</h3>
                      <p style={{ fontSize: "0.8rem", color: "var(--text-secondary)", marginTop: "0.2rem" }}>
                        Opened by {activeTicket.customer.name} ({activeTicket.customer.email}) on {formatDate(activeTicket.createdAt)}
                      </p>
                    </div>
                    {role === "ADMIN" && (
                      <button className="icon-btn icon-btn-danger" onClick={() => handleDeleteTicket(activeTicket.id)}>
                        <Trash2 size={16} />
                      </button>
                    )}
                  </div>

                  {/* Ticket Description */}
                  <div style={{ padding: "1rem 1.5rem", borderBottom: "1px solid var(--border-subtle)", background: "rgba(255, 255, 255, 0.02)" }}>
                    <h5 style={{ fontSize: "0.75rem", textTransform: "uppercase", color: "var(--text-muted)", marginBottom: "0.25rem" }}>Description / Context</h5>
                    <p style={{ fontSize: "0.9rem", whiteSpace: "pre-wrap", color: "var(--text-primary)" }}>{activeTicket.description}</p>
                  </div>

                  {/* Messages / Chat Thread */}
                  <div className="ticket-thread">
                    {ticketMessages.length === 0 ? (
                      <div className="empty-state" style={{ padding: "1.5rem" }}>
                        <Clock size={20} style={{ opacity: 0.3 }} />
                        <p style={{ fontSize: "0.8rem" }}>No responses yet. Send a message to start the conversation.</p>
                      </div>
                    ) : (
                      ticketMessages.map((msg) => (
                        <div key={msg.id} className="ticket-msg">
                          <div className="ticket-msg-meta">
                            <span style={{ fontWeight: 600, color: "var(--accent-secondary)" }}>
                              {msg.sender ? `${msg.sender.name} (${msg.sender.role})` : "System"}
                            </span>
                            <span>{formatDate(msg.createdAt)} {formatTime(msg.createdAt)}</span>
                          </div>
                          <p style={{ whiteSpace: "pre-wrap" }}>{msg.content}</p>
                        </div>
                      ))
                    )}
                  </div>

                  {/* Ticket Workspace Actions */}
                  <div style={{ padding: "1rem 1.5rem", borderTop: "1px solid var(--border-subtle)", background: "rgba(17, 24, 39, 0.4)" }}>
                    {/* Control Bar for Agents */}
                    {(role === "AGENT" || role === "ADMIN") && (
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem", gap: "1rem" }}>
                        <div style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
                          <span style={{ fontSize: "0.8rem", color: "var(--text-secondary)" }}>Status:</span>
                          <button 
                            className="btn btn-secondary" 
                            onClick={() => handleUpdateTicketStatus("OPEN")}
                            style={{ padding: "0.3rem 0.6rem", fontSize: "0.75rem", borderColor: activeTicket.status === "OPEN" ? "var(--accent-danger)" : "transparent" }}
                          >
                            Open
                          </button>
                          <button 
                            className="btn btn-secondary" 
                            onClick={() => handleUpdateTicketStatus("IN_PROGRESS")}
                            style={{ padding: "0.3rem 0.6rem", fontSize: "0.75rem", borderColor: activeTicket.status === "IN_PROGRESS" ? "var(--accent-warning)" : "transparent" }}
                          >
                            In Progress
                          </button>
                          <button 
                            className="btn btn-success" 
                            onClick={() => handleUpdateTicketStatus("RESOLVED")}
                            style={{ padding: "0.3rem 0.6rem", fontSize: "0.75rem", opacity: activeTicket.status === "RESOLVED" ? 1 : 0.6 }}
                          >
                            Resolve
                          </button>
                        </div>

                        {!activeTicket.agent ? (
                          <button className="btn btn-secondary" onClick={handleAssignTicketToMe} style={{ padding: "0.3rem 0.6rem", fontSize: "0.75rem" }}>
                            <UserCheck size={12} /> Claim Ticket
                          </button>
                        ) : (
                          <span style={{ fontSize: "0.8rem", color: "var(--text-secondary)" }}>
                            Assigned to: <strong>{activeTicket.agent.name}</strong>
                          </span>
                        )}
                      </div>
                    )}

                    {/* Customer Actions (e.g. resolve own ticket) */}
                    {role === "CUSTOMER" && activeTicket.status !== "RESOLVED" && (
                      <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: "1rem" }}>
                        <button className="btn btn-success" onClick={() => handleUpdateTicketStatus("RESOLVED")} style={{ padding: "0.3rem 0.6rem", fontSize: "0.75rem" }}>
                          Mark as Resolved
                        </button>
                      </div>
                    )}

                    {/* Quick Reply Form */}
                    {activeTicket.status !== "RESOLVED" ? (
                      <form onSubmit={handleSendTicketMessage} style={{ display: "flex", gap: "0.75rem" }}>
                        <input 
                          type="text" 
                          value={ticketReplyInput}
                          onChange={(e) => setTicketReplyInput(e.target.value)}
                          placeholder="Type reply..."
                          className="chat-input"
                        />
                        <button type="submit" className="btn" disabled={!ticketReplyInput.trim()}>
                          Reply
                        </button>
                      </form>
                    ) : (
                      <div className="badge badge-resolved" style={{ width: "100%", justifyContent: "center", padding: "0.5rem" }}>
                        Ticket Resolved
                      </div>
                    )}
                  </div>

                </div>
              ) : (
                <div className="glass-card" style={{ padding: "3rem", textAlign: "center", display: "flex", flexDirection: "column", alignItems: "center", gap: "1rem" }}>
                  <Ticket size={48} style={{ color: "var(--text-muted)", opacity: 0.2 }} />
                  <h3 style={{ fontSize: "1.1rem" }}>No Ticket Selected</h3>
                  <p style={{ fontSize: "0.85rem", color: "var(--text-secondary)", maxWidth: "320px" }}>
                    Select a support ticket from the list to view conversations, assign agents, and resolve queries.
                  </p>
                </div>
              )}
            </div>

          </div>
        )}

        {/* ==================== CREATE TICKET MODAL/FORM ==================== */}
        {isCreatingTicket && (
          <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", backdropFilter: "blur(4px)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 110 }}>
            <div className="glass-card" style={{ padding: "2rem", width: "100%", maxWidth: "500px", position: "relative" }}>
              <h3 style={{ marginBottom: "1.5rem" }}>Submit Support Ticket</h3>
              <form onSubmit={handleCreateTicket}>
                <div className="form-group">
                  <label>Subject</label>
                  <input 
                    type="text" 
                    value={newTicketSubject}
                    onChange={(e) => setNewTicketSubject(e.target.value)}
                    required
                    placeholder="e.g. Double Billing Charge"
                    className="form-input"
                  />
                </div>
                <div className="form-group">
                  <label>Detailed Issue Description</label>
                  <textarea 
                    value={newTicketDesc}
                    onChange={(e) => setNewTicketDesc(e.target.value)}
                    required
                    rows={4}
                    placeholder="Describe your request in detail..."
                    className="form-textarea"
                  />
                </div>
                <div className="form-group" style={{ marginBottom: "1.5rem" }}>
                  <label>Priority</label>
                  <select 
                    value={newTicketPriority}
                    onChange={(e) => setNewTicketPriority(e.target.value as any)}
                    className="form-select"
                  >
                    <option value="LOW">Low - General Question</option>
                    <option value="MEDIUM">Medium - Setup Issue</option>
                    <option value="HIGH">High - Billing / Server Block</option>
                  </select>
                </div>
                <div style={{ display: "flex", gap: "0.5rem", justifyContent: "flex-end" }}>
                  <button type="button" className="btn btn-secondary" onClick={() => setIsCreatingTicket(false)}>
                    Cancel
                  </button>
                  <button type="submit" className="btn">
                    Submit Ticket
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* ==================== TAB 3: KNOWLEDGE BASE ==================== */}
        {activeTab === "KNOWLEDGE" && (
          <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
            <div className="glass-card" style={{ padding: "1.5rem" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "1rem" }}>
                <div style={{ display: "flex", gap: "0.75rem", flex: 1, maxWidth: "500px" }}>
                  <div style={{ position: "relative", flex: 1 }}>
                    <Search size={16} style={{ position: "absolute", left: "10px", top: "50%", transform: "translateY(-50%)", color: "var(--text-muted)" }} />
                    <input 
                      type="text" 
                      value={articleSearch}
                      onChange={(e) => setArticleSearch(e.target.value)}
                      placeholder="Search knowledge articles..."
                      className="form-input"
                      style={{ paddingLeft: "2.2rem", width: "100%" }}
                    />
                  </div>
                  <button className="btn btn-secondary" onClick={loadArticles}>Search</button>
                </div>
                
                {(role === "ADMIN" || role === "AGENT") && (
                  <button className="btn" onClick={() => setIsCreatingArticle(true)}>
                    <Plus size={14} /> Add Article
                  </button>
                )}
              </div>
            </div>

            {/* Articles List */}
            {articles.length === 0 ? (
              <div className="glass-card empty-state">
                <FileText size={48} style={{ opacity: 0.2 }} />
                <h3>No Documentation Found</h3>
                <p style={{ maxWidth: "320px", fontSize: "0.85rem" }}>
                  Create tutorials and documentation to power your AI chatbot's vector-based RAG search responses.
                </p>
              </div>
            ) : (
              <div className="kb-grid">
                {articles.map((art) => (
                  <div key={art.id} className="glass-card article-card">
                    <div className="article-header">
                      <h4 style={{ fontSize: "1.05rem" }}>{art.title}</h4>
                      <div className="article-actions">
                        <span className="badge badge-priority-low" style={{ fontSize: "0.65rem", padding: "0.1rem 0.4rem" }}>
                          Vector synced
                        </span>
                        {role === "ADMIN" && (
                          <button className="icon-btn icon-btn-danger" onClick={() => handleDeleteArticle(art.id)}>
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </div>
                    <p style={{ fontSize: "0.85rem", color: "var(--text-secondary)", lineHeight: "1.5", flex: 1 }}>
                      {art.content}
                    </p>
                    <div style={{ borderTop: "1px solid var(--border-subtle)", paddingTop: "0.5rem", fontSize: "0.75rem", color: "var(--text-muted)", display: "flex", justifyContent: "space-between" }}>
                      <span>ID: {art.id.substring(0, 12)}...</span>
                      <span>Created: {formatDate(art.createdAt)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ==================== CREATE ARTICLE MODAL ==================== */}
        {isCreatingArticle && (
          <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", backdropFilter: "blur(4px)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 110 }}>
            <div className="glass-card" style={{ padding: "2rem", width: "100%", maxWidth: "600px" }}>
              <h3 style={{ marginBottom: "1.5rem" }}>Create KB Article</h3>
              <form onSubmit={handleCreateArticle}>
                <div className="form-group">
                  <label>Title</label>
                  <input 
                    type="text" 
                    value={newArticleTitle}
                    onChange={(e) => setNewArticleTitle(e.target.value)}
                    required
                    placeholder="e.g. Resolving SMTP Gateway Failures"
                    className="form-input"
                  />
                </div>
                <div className="form-group" style={{ marginBottom: "1.5rem" }}>
                  <label>Content</label>
                  <textarea 
                    value={newArticleContent}
                    onChange={(e) => setNewArticleContent(e.target.value)}
                    required
                    rows={8}
                    placeholder="Describe instructions, details, policies or guidelines..."
                    className="form-textarea"
                  />
                </div>
                <div style={{ display: "flex", gap: "0.5rem", justifyContent: "flex-end" }}>
                  <button type="button" className="btn btn-secondary" onClick={() => setIsCreatingArticle(false)}>
                    Cancel
                  </button>
                  <button type="submit" className="btn">
                    Compute Embeddings & Save
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* ==================== TAB 4: ANALYTICS DASHBOARD ==================== */}
        {activeTab === "ANALYTICS" && role === "ADMIN" && (
          <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
            
            {/* Loading Indicator */}
            {analyticsLoading && (
              <div className="glass-card empty-state">
                <RefreshCw size={24} className="loader-spinner" />
                <p>Syncing statistics...</p>
              </div>
            )}

            {analytics && !analyticsLoading && (
              <>
                {/* 4 Stat Cards */}
                <div className="dashboard-grid">
                  <div className="glass-card stat-card">
                    <div className="stat-info">
                      <p>Total Tickets</p>
                      <h3>{analytics.summary.totalTickets}</h3>
                    </div>
                    <div className="stat-icon">
                      <Ticket size={24} />
                    </div>
                  </div>

                  <div className="glass-card stat-card">
                    <div className="stat-info">
                      <p>AI Deflection Rate</p>
                      <h3>{analytics.summary.aiDeflectionRate}%</h3>
                    </div>
                    <div className="stat-icon cyan-icon">
                      <Bot size={24} />
                    </div>
                  </div>

                  <div className="glass-card stat-card">
                    <div className="stat-info">
                      <p>Knowledge Base Docs</p>
                      <h3>{analytics.summary.totalArticles}</h3>
                    </div>
                    <div className="stat-icon green-icon">
                      <FileText size={24} />
                    </div>
                  </div>

                  <div className="glass-card stat-card">
                    <div className="stat-info">
                      <p>Active Staff & Agents</p>
                      <h3>{analytics.summary.users.agents + analytics.summary.users.admins}</h3>
                    </div>
                    <div className="stat-icon amber-icon">
                      <UserCheck size={24} />
                    </div>
                  </div>
                </div>

                {/* Status Breakdowns */}
                <div className="kb-grid">
                  
                  {/* Card 1: Ticket status */}
                  <div className="glass-card" style={{ padding: "1.5rem" }}>
                    <h4 style={{ fontSize: "1rem", marginBottom: "1rem", display: "flex", gap: "0.5rem", alignItems: "center" }}>
                      <TrendingUp size={16} /> Ticket Status Distribution
                    </h4>
                    
                    <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
                      <div>
                        <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.85rem", marginBottom: "0.25rem" }}>
                          <span>Open</span>
                          <span>{analytics.summary.ticketStatusCounts.OPEN} ({analytics.summary.totalTickets ? Math.round(analytics.summary.ticketStatusCounts.OPEN / analytics.summary.totalTickets * 100) : 0}%)</span>
                        </div>
                        <div style={{ height: "8px", background: "rgba(255,255,255,0.05)", borderRadius: "4px" }}>
                          <div style={{ height: "100%", width: `${analytics.summary.totalTickets ? (analytics.summary.ticketStatusCounts.OPEN / analytics.summary.totalTickets * 100) : 0}%`, background: "var(--accent-danger)", borderRadius: "4px" }} />
                        </div>
                      </div>

                      <div>
                        <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.85rem", marginBottom: "0.25rem" }}>
                          <span>In Progress</span>
                          <span>{analytics.summary.ticketStatusCounts.IN_PROGRESS} ({analytics.summary.totalTickets ? Math.round(analytics.summary.ticketStatusCounts.IN_PROGRESS / analytics.summary.totalTickets * 100) : 0}%)</span>
                        </div>
                        <div style={{ height: "8px", background: "rgba(255,255,255,0.05)", borderRadius: "4px" }}>
                          <div style={{ height: "100%", width: `${analytics.summary.totalTickets ? (analytics.summary.ticketStatusCounts.IN_PROGRESS / analytics.summary.totalTickets * 100) : 0}%`, background: "var(--accent-warning)", borderRadius: "4px" }} />
                        </div>
                      </div>

                      <div>
                        <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.85rem", marginBottom: "0.25rem" }}>
                          <span>Resolved</span>
                          <span>{analytics.summary.ticketStatusCounts.RESOLVED} ({analytics.summary.totalTickets ? Math.round(analytics.summary.ticketStatusCounts.RESOLVED / analytics.summary.totalTickets * 100) : 0}%)</span>
                        </div>
                        <div style={{ height: "8px", background: "rgba(255,255,255,0.05)", borderRadius: "4px" }}>
                          <div style={{ height: "100%", width: `${analytics.summary.totalTickets ? (analytics.summary.ticketStatusCounts.RESOLVED / analytics.summary.totalTickets * 100) : 0}%`, background: "var(--accent-success)", borderRadius: "4px" }} />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Card 2: AI deflection status */}
                  <div className="glass-card" style={{ padding: "1.5rem" }}>
                    <h4 style={{ fontSize: "1rem", marginBottom: "1rem", display: "flex", gap: "0.5rem", alignItems: "center" }}>
                      <Bot size={16} /> AI Chatbot Resolution Summary
                    </h4>
                    
                    <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
                      <div>
                        <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.85rem", marginBottom: "0.25rem" }}>
                          <span>Resolved by AI</span>
                          <span>{analytics.summary.conversationStatusCounts.RESOLVED + analytics.summary.conversationStatusCounts.BOT} ({analytics.summary.aiDeflectionRate}%)</span>
                        </div>
                        <div style={{ height: "8px", background: "rgba(255,255,255,0.05)", borderRadius: "4px" }}>
                          <div style={{ height: "100%", width: `${analytics.summary.aiDeflectionRate}%`, background: "var(--accent-success)", borderRadius: "4px" }} />
                        </div>
                      </div>

                      <div>
                        <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.85rem", marginBottom: "0.25rem" }}>
                          <span>Escalated to Human Agents</span>
                          <span>{analytics.summary.conversationStatusCounts.ESCALATED} ({100 - analytics.summary.aiDeflectionRate}%)</span>
                        </div>
                        <div style={{ height: "8px", background: "rgba(255,255,255,0.05)", borderRadius: "4px" }}>
                          <div style={{ height: "100%", width: `${100 - analytics.summary.aiDeflectionRate}%`, background: "var(--accent-primary)", borderRadius: "4px" }} />
                        </div>
                      </div>
                    </div>
                  </div>

                </div>
              </>
            )}
          </div>
        )}

        {/* ==================== TAB 5: AUDIT LOGS ==================== */}
        {activeTab === "AUDIT" && role === "ADMIN" && (
          <div className="glass-card logs-panel animate-fade-in">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <h3 style={{ fontSize: "1.1rem" }}>System Audit Logs</h3>
                <p style={{ fontSize: "0.8rem", color: "var(--text-secondary)" }}>
                  Real-time transactional audit logs tracking actions, updates, logins, and configurations.
                </p>
              </div>
              <button className="btn btn-secondary" onClick={loadAnalytics} style={{ padding: "0.4rem 0.8rem", fontSize: "0.8rem" }}>
                <RefreshCw size={12} /> Refresh Logs
              </button>
            </div>

            <div className="table-wrapper">
              {analytics?.auditLogs.length === 0 ? (
                <div className="empty-state">
                  <Activity size={32} style={{ opacity: 0.2 }} />
                  <p>No audit logs available.</p>
                </div>
              ) : (
                <table className="audit-table">
                  <thead>
                    <tr>
                      <th>Timestamp</th>
                      <th>Action</th>
                      <th>Performed By</th>
                      <th>Scope / Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {analytics?.auditLogs.map((log) => (
                      <tr key={log.id}>
                        <td style={{ color: "var(--text-secondary)", whiteSpace: "nowrap" }}>
                          {formatDate(log.createdAt)} {formatTime(log.createdAt)}
                        </td>
                        <td>
                          <span className="audit-action-badge">{log.action}</span>
                        </td>
                        <td>
                          {log.user ? (
                            <div>
                              <strong>{log.user.name}</strong>
                              <span style={{ fontSize: "0.75rem", color: "var(--text-muted)", marginLeft: "0.4rem" }}>
                                ({log.user.role})
                              </span>
                            </div>
                          ) : (
                            <span style={{ color: "var(--text-muted)" }}>System / Anonymous</span>
                          )}
                        </td>
                        <td style={{ fontFamily: "monospace", fontSize: "0.8rem", color: "var(--text-secondary)" }}>
                          {JSON.stringify(log.details)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        )}

      </main>
    </div>
  );
}
