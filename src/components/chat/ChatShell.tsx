"use client";

import { useRef, useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import MessageBubble, { type UIMessage } from "./MessageBubble";

export interface ThreadSummary {
  id: string;
  title: string;
  model: string | null;
  updated_at: string;
}

const EXAMPLE_PROMPT =
  "Create a report explaining the recent forest fires in California, what is causing them, and what can be done to avoid it.";

export default function ChatShell({
  threads,
  activeThreadId,
  initialMessages,
  credits,
  hasLlmConfig,
}: {
  threads: ThreadSummary[];
  activeThreadId: string | null;
  initialMessages: UIMessage[];
  credits: number;
  hasLlmConfig: boolean;
}) {
  const router = useRouter();
  const [threadList, setThreadList] = useState(threads);
  const [messages, setMessages] = useState<UIMessage[]>(initialMessages);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [creditsLeft, setCreditsLeft] = useState(credits);
  const [banner, setBanner] = useState<string | null>(null);
  const [creatingThread, setCreatingThread] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages]);

  async function createNewThread() {
    setCreatingThread(true);
    try {
      const res = await fetch("/api/threads", { method: "POST" });
      const data = await res.json();
      if (res.ok && data.thread) {
        router.push(`/chat/${data.thread.id}`);
      }
    } finally {
      setCreatingThread(false);
    }
  }

  async function refreshThreadList() {
    const res = await fetch("/api/threads");
    const data = await res.json();
    if (res.ok) setThreadList(data.threads);
  }

  async function sendMessage(overrideText?: string) {
    const text = (overrideText ?? input).trim();
    if (!text || sending) return;

    let threadId = activeThreadId;
    if (!threadId) {
      const res = await fetch("/api/threads", { method: "POST" });
      const data = await res.json();
      if (!res.ok || !data.thread) {
        setBanner("Could not start a new chat.");
        return;
      }
      threadId = data.thread.id;
      router.push(`/chat/${threadId}`);
    }

    if (!hasLlmConfig) {
      setBanner("Add your API key in Settings before chatting.");
      return;
    }
    if (creditsLeft <= 0) {
      setBanner("You're out of credits.");
      return;
    }

    setBanner(null);
    setInput("");
    setSending(true);
    setCreditsLeft((c) => c - 1);

    const userMsgId = `u-${Date.now()}`;
    const assistantMsgId = `a-${Date.now()}`;
    setMessages((prev) => [
      ...prev,
      { id: userMsgId, role: "user", content: text },
      { id: assistantMsgId, role: "assistant", content: "", pending: true, statusSteps: [] },
    ]);

    try {
      const res = await fetch(`/api/threads/${threadId}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: text }),
      });

      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => ({}));
        setCreditsLeft((c) => c + 1);
        if (res.status === 402) setBanner(data.error ?? "You're out of credits.");
        else setBanner(data.error ?? "Something went wrong.");
        setMessages((prev) => prev.filter((m) => m.id !== assistantMsgId));
        setSending(false);
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      const collectedArtifacts: { type: "pdf"; title: string; url: string }[] = [];

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          if (!line.trim()) continue;
          const event = JSON.parse(line);
          if (event.type === "status") {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId
                  ? { ...m, statusSteps: [...(m.statusSteps ?? []), event.message] }
                  : m
              )
            );
          } else if (event.type === "artifact") {
            collectedArtifacts.push(event.artifact);
          } else if (event.type === "final") {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId
                  ? {
                      ...m,
                      content: event.content,
                      artifacts: event.artifacts ?? collectedArtifacts,
                      pending: false,
                    }
                  : m
              )
            );
          } else if (event.type === "error") {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId
                  ? { ...m, content: `⚠️ ${event.message}`, pending: false }
                  : m
              )
            );
          }
        }
      }
    } catch {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantMsgId
            ? { ...m, content: "⚠️ Network error — please try again.", pending: false }
            : m
        )
      );
    } finally {
      setSending(false);
      refreshThreadList();
    }
  }

  return (
    <div className="flex h-screen">
      {sidebarOpen && (
        <div
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 z-30 bg-black/60 md:hidden"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 shrink-0 -translate-x-full flex-col border-r border-neutral-800 bg-neutral-950 transition-transform duration-200 md:relative md:translate-x-0 ${
          sidebarOpen ? "translate-x-0" : ""
        }`}
      >
        <div className="p-3">
          <Link href="/chat" className="mb-3 block font-semibold tracking-tight">
            MicroManus
          </Link>
          <button
            onClick={() => {
              setSidebarOpen(false);
              createNewThread();
            }}
            disabled={creatingThread}
            className="w-full rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm font-medium hover:bg-neutral-800 disabled:opacity-50"
          >
            + New chat
          </button>
        </div>
        <div className="flex-1 space-y-1 overflow-y-auto px-2">
          {threadList.map((t) => (
            <Link
              key={t.id}
              href={`/chat/${t.id}`}
              onClick={() => setSidebarOpen(false)}
              className={`block truncate rounded-lg px-3 py-2 text-sm ${
                t.id === activeThreadId
                  ? "bg-neutral-800 text-white"
                  : "text-neutral-400 hover:bg-neutral-900 hover:text-white"
              }`}
            >
              {t.title}
            </Link>
          ))}
        </div>
        <div className="space-y-1 border-t border-neutral-800 p-3 text-sm">
          <Link href="/settings" className="block rounded-lg px-2 py-1.5 text-neutral-400 hover:text-white">
            Settings
          </Link>
          <Link href="/usage" className="block rounded-lg px-2 py-1.5 text-neutral-400 hover:text-white">
            Usage &amp; cost
          </Link>
          <div className="rounded-lg px-2 py-1.5 text-xs text-neutral-500">
            {creditsLeft} credit{creditsLeft === 1 ? "" : "s"} remaining
          </div>
        </div>
      </aside>

      <main className="flex flex-1 flex-col">
        <div className="flex items-center gap-2 border-b border-neutral-800 px-4 py-2 md:hidden">
          <button
            onClick={() => setSidebarOpen(true)}
            className="rounded-md p-1.5 text-neutral-400 hover:bg-neutral-900 hover:text-white"
            aria-label="Open chat list"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M3 12h18M3 6h18M3 18h18" />
            </svg>
          </button>
          <span className="text-sm font-medium text-neutral-300">
            {threadList.find((t) => t.id === activeThreadId)?.title ?? "MicroManus"}
          </span>
        </div>
        <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-6 sm:px-8">
          <div className="mx-auto flex max-w-3xl flex-col gap-5">
            {messages.length === 0 && (
              <div className="mt-12 text-center">
                <h2 className="text-xl font-semibold text-neutral-200">
                  What should MicroManus research?
                </h2>
                <p className="mt-2 text-sm text-neutral-500">
                  It can search the web, read sources, and produce a cited PDF report.
                </p>
                <button
                  onClick={() => sendMessage(EXAMPLE_PROMPT)}
                  className="mt-5 max-w-lg rounded-xl border border-neutral-800 bg-neutral-900 px-4 py-3 text-left text-sm text-neutral-300 hover:border-brand-600 hover:bg-neutral-800"
                >
                  “{EXAMPLE_PROMPT}”
                </button>
              </div>
            )}
            {messages.map((m) => (
              <MessageBubble key={m.id} message={m} />
            ))}
          </div>
        </div>

        {banner && (
          <div className="mx-4 mb-2 rounded-lg border border-amber-800 bg-amber-950/50 px-4 py-2 text-sm text-amber-200 sm:mx-8">
            {banner}{" "}
            <Link href="/paywall" className="underline">
              Add credits →
            </Link>
          </div>
        )}

        <div className="border-t border-neutral-800 p-4 sm:p-6">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage();
            }}
            className="mx-auto flex max-w-3xl items-end gap-2"
          >
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  sendMessage();
                }
              }}
              rows={1}
              placeholder="Ask MicroManus to research something…"
              className="max-h-40 flex-1 resize-none rounded-xl border border-neutral-700 bg-neutral-900 px-4 py-3 text-sm outline-none focus:border-brand-500"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="shrink-0 rounded-xl bg-brand-600 px-4 py-3 text-sm font-medium text-white hover:bg-brand-500 disabled:opacity-50"
            >
              {sending ? "…" : "Send"}
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}
