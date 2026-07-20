import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import ChatShell from "@/components/chat/ChatShell";
import type { UIMessage } from "@/components/chat/MessageBubble";

export default async function ChatThreadPage({
  params,
}: {
  params: { threadId: string };
}) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const [{ data: thread }, { data: threads }, { data: profile }, { data: config }] =
    await Promise.all([
      supabase
        .from("threads")
        .select("id, title")
        .eq("id", params.threadId)
        .eq("user_id", user!.id)
        .maybeSingle(),
      supabase
        .from("threads")
        .select("id, title, model, updated_at")
        .eq("user_id", user!.id)
        .order("updated_at", { ascending: false }),
      supabase.from("profiles").select("credits").eq("user_id", user!.id).maybeSingle(),
      supabase.from("llm_configs").select("id").eq("user_id", user!.id).maybeSingle(),
    ]);

  if (!thread) {
    redirect("/chat");
  }

  const { data: messageRows } = await supabase
    .from("messages")
    .select("id, role, content, artifact, status_steps, created_at")
    .eq("thread_id", params.threadId)
    .order("created_at", { ascending: true });

  const initialMessages: UIMessage[] = (messageRows ?? []).map((m) => ({
    id: m.id,
    role: m.role as "user" | "assistant",
    content: m.content,
    artifact: m.artifact as UIMessage["artifact"],
    statusSteps: (m.status_steps as string[] | null) ?? undefined,
  }));

  return (
    <ChatShell
      threads={threads ?? []}
      activeThreadId={params.threadId}
      initialMessages={initialMessages}
      credits={profile?.credits ?? 0}
      hasLlmConfig={!!config}
    />
  );
}
