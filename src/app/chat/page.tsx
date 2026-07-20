import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import ChatShell from "@/components/chat/ChatShell";

export default async function ChatIndexPage() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const [{ data: threads }, { data: profile }, { data: config }] = await Promise.all([
    supabase
      .from("threads")
      .select("id, title, model, updated_at")
      .eq("user_id", user!.id)
      .order("updated_at", { ascending: false }),
    supabase.from("profiles").select("credits").eq("user_id", user!.id).maybeSingle(),
    supabase.from("llm_configs").select("id").eq("user_id", user!.id).maybeSingle(),
  ]);

  if (threads && threads.length > 0) {
    redirect(`/chat/${threads[0].id}`);
  }

  return (
    <ChatShell
      threads={threads ?? []}
      activeThreadId={null}
      initialMessages={[]}
      credits={profile?.credits ?? 0}
      hasLlmConfig={!!config}
    />
  );
}
