import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { testConnection } from "@/lib/llm/router";
import { describeProviderError } from "@/lib/llm/errors";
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
    const message = describeProviderError(err);
    return NextResponse.json({ ok: false, error: message }, { status: 200 });
  }
}
