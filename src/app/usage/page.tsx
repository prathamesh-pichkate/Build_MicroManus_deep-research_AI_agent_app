import { createClient } from "@/lib/supabase/server";
import Nav from "@/components/Nav";

interface ThreadUsage {
  threadId: string;
  title: string;
  models: Set<string>;
  messageCount: number;
  inputTokens: number;
  outputTokens: number;
  cachedTokens: number;
  costUsd: number;
}

export default async function UsagePage() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const [{ data: profile }, { data: threads }, { data: usageRecords }, { data: messages }] =
    await Promise.all([
      supabase.from("profiles").select("credits").eq("user_id", user!.id).maybeSingle(),
      supabase
        .from("threads")
        .select("id, title, created_at")
        .eq("user_id", user!.id)
        .order("created_at", { ascending: false }),
      supabase
        .from("usage_records")
        .select("thread_id, model, input_tokens, output_tokens, cached_tokens, cost_usd")
        .eq("user_id", user!.id),
      supabase.from("messages").select("id, thread_id, role").eq("user_id", user!.id),
    ]);

  const byThread = new Map<string, ThreadUsage>();
  for (const t of threads ?? []) {
    byThread.set(t.id, {
      threadId: t.id,
      title: t.title,
      models: new Set(),
      messageCount: 0,
      inputTokens: 0,
      outputTokens: 0,
      cachedTokens: 0,
      costUsd: 0,
    });
  }
  for (const m of messages ?? []) {
    const row = byThread.get(m.thread_id);
    if (row) row.messageCount += 1;
  }
  for (const u of usageRecords ?? []) {
    const row = byThread.get(u.thread_id);
    if (!row) continue;
    row.models.add(u.model);
    row.inputTokens += u.input_tokens;
    row.outputTokens += u.output_tokens;
    row.cachedTokens += u.cached_tokens;
    row.costUsd += Number(u.cost_usd);
  }

  const rows = Array.from(byThread.values()).sort((a, b) => b.costUsd - a.costUsd);
  const totals = rows.reduce(
    (acc, r) => ({
      messageCount: acc.messageCount + r.messageCount,
      inputTokens: acc.inputTokens + r.inputTokens,
      outputTokens: acc.outputTokens + r.outputTokens,
      cachedTokens: acc.cachedTokens + r.cachedTokens,
      costUsd: acc.costUsd + r.costUsd,
    }),
    { messageCount: 0, inputTokens: 0, outputTokens: 0, cachedTokens: 0, costUsd: 0 }
  );
  const maxCost = Math.max(...rows.map((r) => r.costUsd), 0.000001);

  return (
    <div className="flex min-h-screen flex-col">
      <Nav credits={profile?.credits ?? 0} active="usage" />
      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10">
        <h1 className="text-2xl font-semibold">Usage &amp; cost</h1>
        <p className="mt-1 text-sm text-neutral-400">
          Cost is computed from the model connected at the time of each call,
          split by input, output, and cached tokens.
        </p>

        {rows.length === 0 ? (
          <p className="mt-10 text-neutral-500">
            No chats yet. Start one from the Chat page to see usage here.
          </p>
        ) : (
          <>
            <div className="mt-8 overflow-x-auto rounded-xl border border-neutral-800">
              <table className="w-full min-w-[720px] text-sm">
                <thead>
                  <tr className="border-b border-neutral-800 bg-neutral-900/60 text-left text-xs uppercase tracking-wide text-neutral-500">
                    <th className="px-4 py-3">Thread</th>
                    <th className="px-4 py-3">Model(s)</th>
                    <th className="px-4 py-3 text-right">Messages</th>
                    <th className="px-4 py-3 text-right">Input tok.</th>
                    <th className="px-4 py-3 text-right">Output tok.</th>
                    <th className="px-4 py-3 text-right">Cached tok.</th>
                    <th className="px-4 py-3 text-right">Cost</th>
                    <th className="px-4 py-3">Spend</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.threadId} className="border-b border-neutral-900 last:border-0">
                      <td className="max-w-[220px] truncate px-4 py-3 text-neutral-200">
                        {r.title}
                      </td>
                      <td className="px-4 py-3 text-neutral-400">
                        {Array.from(r.models).join(", ") || "—"}
                      </td>
                      <td className="px-4 py-3 text-right text-neutral-300">{r.messageCount}</td>
                      <td className="px-4 py-3 text-right text-neutral-300">
                        {r.inputTokens.toLocaleString()}
                      </td>
                      <td className="px-4 py-3 text-right text-neutral-300">
                        {r.outputTokens.toLocaleString()}
                      </td>
                      <td className="px-4 py-3 text-right text-neutral-300">
                        {r.cachedTokens.toLocaleString()}
                      </td>
                      <td className="px-4 py-3 text-right font-medium text-neutral-100">
                        ${r.costUsd.toFixed(4)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="h-1.5 w-32 overflow-hidden rounded-full bg-neutral-800">
                          <div
                            className="h-full rounded-full bg-brand-500"
                            style={{ width: `${Math.max((r.costUsd / maxCost) * 100, 2)}%` }}
                          />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-neutral-900/60 font-medium">
                    <td className="px-4 py-3" colSpan={2}>
                      Total
                    </td>
                    <td className="px-4 py-3 text-right">{totals.messageCount}</td>
                    <td className="px-4 py-3 text-right">
                      {totals.inputTokens.toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {totals.outputTokens.toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {totals.cachedTokens.toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-right">${totals.costUsd.toFixed(4)}</td>
                    <td className="px-4 py-3" />
                  </tr>
                </tfoot>
              </table>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
