import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { decrypt, encrypt, maskKey } from "@/lib/crypto";

export async function GET() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const { data } = await supabase
    .from("llm_configs")
    .select("provider, base_url, model, encrypted_api_key, last_test_ok, last_test_at")
    .eq("user_id", user.id)
    .maybeSingle();

  if (!data) return NextResponse.json({ config: null });

  return NextResponse.json({
    config: {
      provider: data.provider,
      baseUrl: data.base_url,
      model: data.model,
      maskedKey: maskKeySafe(data.encrypted_api_key),
      lastTestOk: data.last_test_ok,
      lastTestAt: data.last_test_at,
    },
  });
}

export async function POST(request: Request) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const body = await request.json().catch(() => ({}));
  const { provider, baseUrl, apiKey, model } = body as {
    provider?: string;
    baseUrl?: string;
    apiKey?: string;
    model?: string;
  };

  if (!provider || !baseUrl || !apiKey || !model) {
    return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
  }

  const admin = createAdminClient();

  let encrypted: string;
  try {
    encrypted = encrypt(apiKey);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Encryption failed";
    return NextResponse.json({ error: `Server misconfiguration: ${message}` }, { status: 500 });
  }

  const { error } = await admin.from("llm_configs").upsert(
    {
      user_id: user.id,
      provider,
      base_url: baseUrl,
      model,
      encrypted_api_key: encrypted,
      last_test_ok: null,
      last_test_at: null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id" }
  );

  if (error) {
    return NextResponse.json({ error: "Could not save configuration" }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}

function maskKeySafe(encrypted: string): string {
  try {
    return maskKey(decrypt(encrypted));
  } catch {
    return "••••••••";
  }
}
