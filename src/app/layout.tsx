import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "MicroManus — Deep Research AI Agent",
  description:
    "MicroManus is a deep-research AI agent that searches the web, reads sources, and writes cited PDF reports. Bring your own OpenAI, Anthropic, or Kimi API key.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
