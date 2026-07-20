import { createClient } from "@/lib/supabase/server";
import { decrypt, maskKey } from "@/lib/crypto";
import Nav from "@/components/Nav";
import SettingsForm from "@/components/SettingsForm";

export default async function SettingsPage() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const [{ data: profile }, { data: config }] = await Promise.all([
    supabase.from("profiles").select("credits").eq("user_id", user!.id).maybeSingle(),
    supabase
      .from("llm_configs")
      .select("provider, base_url, model, encrypted_api_key, last_test_ok, last_test_at")
      .eq("user_id", user!.id)
      .maybeSingle(),
  ]);

  let maskedKey: string | null = null;
  if (config?.encrypted_api_key) {
    try {
      maskedKey = maskKey(decrypt(config.encrypted_api_key));
    } catch {
      maskedKey = "••••••••";
    }
  }

  return (
    <div className="flex min-h-screen flex-col">
      <Nav credits={profile?.credits ?? 0} active="settings" />
      <main className="mx-auto w-full max-w-2xl flex-1 px-6 py-10">
        <h1 className="text-2xl font-semibold">Model settings</h1>
        <p className="mt-1 text-sm text-neutral-400">
          Bring your own API key. It's encrypted at rest and only used
          server-side to call your chosen provider on your behalf — we never
          pre-load a key of our own.
        </p>

        <SettingsForm
          initial={
            config
              ? {
                  provider: config.provider,
                  baseUrl: config.base_url,
                  model: config.model,
                  maskedKey,
                  lastTestOk: config.last_test_ok,
                }
              : null
          }
        />
      </main>
    </div>
  );
}
