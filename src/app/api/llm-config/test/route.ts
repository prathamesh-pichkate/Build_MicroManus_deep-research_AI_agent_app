import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { testConnection } from "@/lib/llm/router";
import { decrypt } from "@/lib/crypto";
import type { Provider } from "@/lib/pricing";

export async function POST(request: Request) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const body = await request.json().catch(() => ({}));
  let { provider, baseUrl, apiKey, model } = body as {
    provider?: Provider;
    baseUrl?: string;
    apiKey?: string;
    model?: string;
  };

  const admin = createAdminClient();

  if (!apiKey) {
    // No new key typed — fall back to the already-saved, encrypted key.
    const { data: saved } = await admin
      .from("llm_configs")
      .select("provider, base_url, model, encrypted_api_key")
      .eq("user_id", user.id)
      .maybeSingle();
    if (saved) {
      provider = provider ?? (saved.provider as Provider);
      baseUrl = baseUrl ?? saved.base_url;
      model = model ?? saved.model;
      try {
        apiKey = decrypt(saved.encrypted_api_key);
      } catch {
        apiKey = undefined;
      }
    }
  }

  if (!provider || !baseUrl || !apiKey || !model) {
    return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
  }

  try {
    await testConnection({ provider, baseUrl, apiKey, model });
    await admin
      .from("llm_configs")
      .update({ last_test_ok: true, last_test_at: new Date().toISOString() })
      .eq("user_id", user.id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    await admin
      .from("llm_configs")
      .update({ last_test_ok: false, last_test_at: new Date().toISOString() })
      .eq("user_id", user.id);
    const message = extractProviderError(err);
    return NextResponse.json({ ok: false, error: message }, { status: 200 });
  }
}

function extractProviderError(err: unknown): string {
  if (err && typeof err === "object" && "status" in err) {
    const status = (err as { status?: number }).status;
    if (status === 401 || status === 403) {
      return "Your API key was rejected by the provider — check settings.";
    }
    if (status === 404) {
      return "The model or endpoint was not found — check the model name and base URL.";
    }
    if (status === 429) {
      return "Rate limited by the provider. Try again shortly.";
    }
  }
  const message = err instanceof Error ? err.message : "Connection failed";
  return message.slice(0, 300);
}
