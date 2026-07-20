"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function PaywallPage() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState<"coupon" | "stripe" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function redeemCoupon(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading("coupon");
    try {
      const res = await fetch("/api/coupon", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Something went wrong");
        setLoading(null);
        return;
      }
      router.push("/chat");
      router.refresh();
    } catch {
      setError("Network error — please try again");
      setLoading(null);
    }
  }

  async function payWithStripe() {
    setError(null);
    setLoading("stripe");
    try {
      const res = await fetch("/api/stripe/checkout", { method: "POST" });
      const data = await res.json();
      if (!res.ok || !data.url) {
        setError(data.error ?? "Could not start checkout");
        setLoading(null);
        return;
      }
      window.location.href = data.url;
    } catch {
      setError("Network error — please try again");
      setLoading(null);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center px-6 py-16">
      <div className="rounded-2xl border border-neutral-800 bg-neutral-900/60 p-8 shadow-xl">
        <h1 className="text-2xl font-semibold">Unlock MicroManus</h1>
        <p className="mt-2 text-sm text-neutral-400">
          You're signed in, but chat is locked until you unlock 5 credits.
          Choose either option below.
        </p>

        <form onSubmit={redeemCoupon} className="mt-8">
          <label className="mb-2 block text-sm font-medium text-neutral-300">
            Have a coupon code?
          </label>
          <div className="flex gap-2">
            <input
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="SID_DRDROID"
              className="flex-1 rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 text-sm outline-none focus:border-brand-500"
              autoCapitalize="characters"
            />
            <button
              type="submit"
              disabled={loading !== null || !code}
              className="shrink-0 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-500 disabled:opacity-50"
            >
              {loading === "coupon" ? "Applying…" : "Apply"}
            </button>
          </div>
        </form>

        <div className="my-6 flex items-center gap-3 text-xs uppercase tracking-wide text-neutral-500">
          <div className="h-px flex-1 bg-neutral-800" />
          or
          <div className="h-px flex-1 bg-neutral-800" />
        </div>

        <button
          onClick={payWithStripe}
          disabled={loading !== null}
          className="w-full rounded-lg border border-neutral-700 bg-neutral-950 px-4 py-3 text-sm font-medium hover:bg-neutral-800 disabled:opacity-50"
        >
          {loading === "stripe" ? "Redirecting to Stripe…" : "Pay $5 with card → get 5 credits"}
        </button>
        <p className="mt-3 text-xs text-neutral-500">
          Test mode — use card <code className="rounded bg-neutral-800 px-1 py-0.5">4242 4242 4242 4242</code>,
          any future expiry date, any CVC, and any ZIP.
        </p>

        {error && (
          <p className="mt-4 rounded-lg border border-red-900 bg-red-950/50 px-3 py-2 text-sm text-red-300">
            {error}
          </p>
        )}
      </div>
    </main>
  );
}
