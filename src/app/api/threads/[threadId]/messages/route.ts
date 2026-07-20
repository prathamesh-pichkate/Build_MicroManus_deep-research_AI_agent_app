import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { decrypt } from "@/lib/crypto";
import { runAgentLoop } from "@/lib/agent/loop";
import { calculateCostUsd } from "@/lib/pricing";
import type { AgentMessage, LLMConfig } from "@/lib/llm/types";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(
  request: NextRequest,
  { params }: { params: { threadId: string } }
) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const body = await request.json().catch(() => ({}));
  const content = typeof body.content === "string" ? body.content.trim() : "";
  if (!content) {
    return NextResponse.json({ error: "Message content is required" }, { status: 400 });
  }

  const { data: thread } = await supabase
    .from("threads")
    .select("id, title")
    .eq("id", params.threadId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!thread) {
    return NextResponse.json({ error: "Thread not found" }, { status: 404 });
  }

  const { data: llmConfigRow } = await supabase
    .from("llm_configs")
    .select("provider, base_url, model, encrypted_api_key")
    .eq("user_id", user.id)
    .maybeSingle();

  if (!llmConfigRow) {
    return NextResponse.json(
      { error: "No API key configured. Add one in Settings before chatting." },
      { status: 400 }
    );
  }

  let apiKey: string;
  try {
    apiKey = decrypt(llmConfigRow.encrypted_api_key);
  } catch {
    return NextResponse.json(
      { error: "Stored API key could not be decrypted. Please re-save it in Settings." },
      { status: 500 }
    );
  }

  const llmConfig: LLMConfig = {
    provider: llmConfigRow.provider as LLMConfig["provider"],
    baseUrl: llmConfigRow.base_url,
    model: llmConfigRow.model,
    apiKey,
  };

  const admin = createAdminClient();
  const { data: creditConsumed } = await admin.rpc("consume_credit", {
    p_user_id: user.id,
  });
  if (!creditConsumed) {
    return NextResponse.json(
      { error: "You're out of credits. Add more to keep chatting.", code: "NO_CREDITS" },
      { status: 402 }
    );
  }

  const { data: userMessage, error: insertUserError } = await supabase
    .from("messages")
    .insert({ thread_id: thread.id, user_id: user.id, role: "user", content })
    .select("id, created_at")
    .single();

  if (insertUserError || !userMessage) {
    return NextResponse.json({ error: "Could not save message" }, { status: 500 });
  }

  if (thread.title === "New chat") {
    const autoTitle = content.length > 60 ? `${content.slice(0, 57)}...` : content;
    await supabase.from("threads").update({ title: autoTitle }).eq("id", thread.id);
  }
  await supabase
    .from("threads")
    .update({ updated_at: new Date().toISOString(), model: llmConfig.model })
    .eq("id", thread.id);

  const { data: priorMessages } = await supabase
    .from("messages")
    .select("role, content")
    .eq("thread_id", thread.id)
    .order("created_at", { ascending: true });

  const conversation: AgentMessage[] = (priorMessages ?? []).map((m) => ({
    role: m.role as "user" | "assistant",
    content: m.content,
  }));

  const encoder = new TextEncoder();
  const statusSteps: string[] = [];

  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: Record<string, unknown>) => {
        controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
      };

      send({ type: "status", message: "Thinking…" });

      try {
        const result = await runAgentLoop(llmConfig, conversation, user.id, async (event) => {
          if (event.type === "status") {
            statusSteps.push(event.message);
            send({ type: "status", message: event.message });
          } else if (event.type === "artifact") {
            send({ type: "artifact", artifact: event.artifact });
          } else if (event.type === "usage") {
            const cost = calculateCostUsd(
              event.model,
              event.usage.inputTokens,
              event.usage.outputTokens,
              event.usage.cachedTokens
            );
            await admin.from("usage_records").insert({
              thread_id: thread.id,
              user_id: user.id,
              model: event.model,
              input_tokens: event.usage.inputTokens,
              output_tokens: event.usage.outputTokens,
              cached_tokens: event.usage.cachedTokens,
              cost_usd: cost,
            });
          }
        });

        const primaryArtifact = result.artifacts[0] ?? null;

        await supabase.from("messages").insert({
          thread_id: thread.id,
          user_id: user.id,
          role: "assistant",
          content: result.finalContent,
          artifact: primaryArtifact,
          status_steps: statusSteps,
        });

        send({ type: "final", content: result.finalContent, artifacts: result.artifacts });
      } catch (err) {
        const message =
          err instanceof Error ? mapProviderError(err) : "The agent hit an unexpected error.";
        await supabase.from("messages").insert({
          thread_id: thread.id,
          user_id: user.id,
          role: "assistant",
          content: `⚠️ ${message}`,
          status_steps: statusSteps,
        });
        send({ type: "error", message });
      } finally {
        send({ type: "done" });
        controller.close();
      }
    },
  });

  return new NextResponse(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
    },
  });
}

function mapProviderError(err: Error & { status?: number }): string {
  if (err.status === 401 || err.status === 403) {
    return "Your API key was rejected by the provider — check settings.";
  }
  if (err.status === 404) {
    return "The configured model or endpoint was not found — check settings.";
  }
  if (err.status === 429) {
    return "The provider rate-limited this request. Try again shortly.";
  }
  return err.message || "The agent hit an unexpected error.";
}
