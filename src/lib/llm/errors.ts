interface ProviderErrorLike {
  status?: number;
  code?: string | null;
  type?: string | null;
  message?: string;
}

// Shared by the settings "test connection" route and the chat route, so
// both surface the same diagnosis for a given provider failure.
export function describeProviderError(err: unknown): string {
  const e = (err ?? {}) as ProviderErrorLike;

  if (e.status === 401 || e.status === 403) {
    return "Your API key was rejected by the provider — check settings.";
  }
  if (e.status === 404) {
    return "The model or endpoint was not found — check the model name and base URL.";
  }
  if (e.status === 429) {
    const signal = `${e.code ?? ""} ${e.type ?? ""} ${e.message ?? ""}`.toLowerCase();
    if (signal.includes("quota") || signal.includes("insufficient") || signal.includes("billing")) {
      return (
        "The provider rejected this for insufficient quota/billing, not a rate limit — " +
        "add a payment method or credit balance on your API provider account. " +
        (e.message ? `(${e.message})` : "")
      ).trim();
    }
    return `The provider rate-limited this request — try again in a minute.${
      e.message ? ` (${e.message})` : ""
    }`;
  }

  const message = err instanceof Error ? err.message : "Connection failed";
  return message.slice(0, 300);
}
