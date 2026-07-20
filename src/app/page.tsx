import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import SignInButtons from "@/components/SignInButtons";

export default async function LandingPage() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (user) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("unlocked_at")
      .eq("user_id", user.id)
      .maybeSingle();
    redirect(profile?.unlocked_at ? "/chat" : "/paywall");
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-6xl flex-col-reverse items-center justify-center gap-12 px-6 py-16 lg:flex-row lg:justify-between">
      <div className="w-full max-w-sm">
        <div className="rounded-2xl border border-neutral-800 bg-neutral-900/60 p-8 shadow-xl backdrop-blur">
          <h2 className="mb-1 text-xl font-semibold">Sign in to MicroManus</h2>
          <p className="mb-6 text-sm text-neutral-400">
            New here? Signing in creates your account automatically.
          </p>
          <SignInButtons />
          <p className="mt-6 text-xs text-neutral-500">
            After signing in you&apos;ll unlock 5 free credits with coupon{" "}
            <code className="rounded bg-neutral-800 px-1 py-0.5 text-neutral-300">
              SID_DRDROID
            </code>{" "}
            or a $5 test payment.
          </p>
        </div>
      </div>

      <div className="max-w-xl">
        <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-brand-800 bg-brand-900/40 px-3 py-1 text-xs font-medium text-brand-200">
          Deep research agent · BYOK · usage-based billing
        </div>
        <h1 className="text-4xl font-bold leading-tight tracking-tight sm:text-5xl">
          MicroManus reads the web
          <br />
          so you don&apos;t have to.
        </h1>
        <p className="mt-5 text-lg text-neutral-400">
          Ask a question, get a researched, cited answer — and a downloadable
          PDF report when you need one. MicroManus searches, reads sources,
          thinks, and iterates in a real agent loop, streamed live to your
          chat.
        </p>
        <ul className="mt-8 space-y-3 text-sm text-neutral-300">
          <li className="flex items-start gap-2">
            <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-400" />
            Bring your own OpenAI, Anthropic (Claude), or Kimi API key — never
            stored in plaintext, never shared.
          </li>
          <li className="flex items-start gap-2">
            <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-400" />
            Live web search + page reading tools, streamed agent status like
            &quot;Searching…&quot; and &quot;Reading…&quot;.
          </li>
          <li className="flex items-start gap-2">
            <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-400" />
            Per-chat cost dashboard broken down by input / output / cached
            tokens, priced from the model you connected.
          </li>
        </ul>
      </div>
    </main>
  );
}
