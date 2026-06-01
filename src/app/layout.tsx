import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "AI HelpDesk - Intelligent Customer Support Platform",
  description: "An AI-powered customer support platform combining knowledge base management, ticketing, and vector-based conversational AI.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
