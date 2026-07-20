"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { MODELS, type Provider } from "@/lib/pricing";

interface InitialConfig {
  provider: string;
  baseUrl: string;
  model: string;
  maskedKey: string | null;
  lastTestOk: boolean | null;
}

const PROVIDER_LABELS: Record<Provider, string> = {
  openai: "OpenAI",
  anthropic: "Anthropic (Claude)",
  kimi: "Kimi (Moonshot)",
};

export default function SettingsForm({ initial }: { initial: InitialConfig | null }) {
  const router = useRouter();
  const [provider, setProvider] = useState<Provider>(
    (initial?.provider as Provider) ?? "openai"
  );
  const modelsForProvider = MODELS.filter((m) => m.provider === provider);
  const [model, setModel] = useState(initial?.model ?? modelsForProvider[0].id);
  const [baseUrl, setBaseUrl] = useState(
    initial?.baseUrl ?? modelsForProvider[0].defaultBaseUrl
  );
  const [apiKey, setApiKey] = useState("");
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; error?: string } | null>(
    initial?.lastTestOk === null || initial?.lastTestOk === undefined
      ? null
      : { ok: initial.lastTestOk }
  );
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  function onProviderChange(p: Provider) {
    setProvider(p);
    const first = MODELS.find((m) => m.provider === p)!;
    setModel(first.id);
    setBaseUrl(first.defaultBaseUrl);
    setTestResult(null);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSaveMessage(null);
    try {
      const res = await fetch("/api/llm-config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider, baseUrl, apiKey, model }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSaveMessage(data.error ?? "Could not save");
      } else {
        setSaveMessage("Saved.");
        setApiKey("");
        router.refresh();
      }
    } catch {
      setSaveMessage("Network error");
    } finally {
      setSaving(false);
    }
  }

  async function testConnection() {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await fetch("/api/llm-config/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider, baseUrl, apiKey, model }),
      });
      const data = await res.json();
      setTestResult({ ok: data.ok, error: data.error });
    } catch {
      setTestResult({ ok: false, error: "Network error" });
    } finally {
      setTesting(false);
    }
  }

  return (
    <form onSubmit={save} className="mt-8 space-y-6">
      <div>
        <label className="mb-2 block text-sm font-medium text-neutral-300">Provider</label>
        <div className="flex gap-2">
          {(Object.keys(PROVIDER_LABELS) as Provider[]).map((p) => (
            <button
              type="button"
              key={p}
              onClick={() => onProviderChange(p)}
              className={`rounded-lg border px-3 py-2 text-sm font-medium transition ${
                provider === p
                  ? "border-brand-500 bg-brand-900/40 text-brand-100"
                  : "border-neutral-700 bg-neutral-900 text-neutral-300 hover:bg-neutral-800"
              }`}
            >
              {PROVIDER_LABELS[p]}
            </button>
          ))}
        </div>
      </div>

      <div>
        <label className="mb-2 block text-sm font-medium text-neutral-300">Model</label>
        <select
          value={model}
          onChange={(e) => setModel(e.target.value)}
          className="w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 text-sm outline-none focus:border-brand-500"
        >
          {modelsForProvider.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label} — ${m.pricing.input}/${m.pricing.output} per 1M in/out
            </option>
          ))}
        </select>
      </div>

      <div>
        <label className="mb-2 block text-sm font-medium text-neutral-300">Base URL</label>
        <input
          value={baseUrl}
          onChange={(e) => setBaseUrl(e.target.value)}
          className="w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 text-sm font-mono outline-none focus:border-brand-500"
        />
        <p className="mt-1 text-xs text-neutral-500">
          OpenAI-compatible endpoints work automatically. If this URL contains
          &quot;anthropic&quot;, requests are translated to the native Anthropic
          Messages API.
        </p>
      </div>

      <div>
        <label className="mb-2 block text-sm font-medium text-neutral-300">API key</label>
        <input
          type="password"
          value={apiKey}
          onChange={(e) => setApiKey(e.target.value)}
          placeholder={initial?.maskedKey ?? "sk-..."}
          className="w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 text-sm font-mono outline-none focus:border-brand-500"
        />
        {initial?.maskedKey && (
          <p className="mt-1 text-xs text-neutral-500">
            Currently saved: {initial.maskedKey}. Leave blank to keep it, or
            paste a new key to replace it.
          </p>
        )}
      </div>

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={testConnection}
          disabled={testing || (!apiKey && !initial?.maskedKey)}
          className="rounded-lg border border-neutral-700 bg-neutral-900 px-4 py-2 text-sm font-medium hover:bg-neutral-800 disabled:opacity-50"
        >
          {testing ? "Testing…" : "Test connection"}
        </button>
        <button
          type="submit"
          disabled={saving || !apiKey}
          className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-500 disabled:opacity-50"
        >
          {saving ? "Saving…" : "Save"}
        </button>
        {saveMessage && <span className="text-sm text-neutral-400">{saveMessage}</span>}
      </div>

      {testResult && (
        <p
          className={`rounded-lg border px-3 py-2 text-sm ${
            testResult.ok
              ? "border-green-900 bg-green-950/50 text-green-300"
              : "border-red-900 bg-red-950/50 text-red-300"
          }`}
        >
          {testResult.ok
            ? "Connection successful — you're ready to chat."
            : testResult.error ?? "Connection failed."}
        </p>
      )}

      <p className="text-xs text-neutral-500">
        Test connection uses the key you just typed, or falls back to your
        saved key if you leave the field blank.
      </p>
    </form>
  );
}
