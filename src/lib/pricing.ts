export type Provider = "openai" | "anthropic" | "kimi";

export interface ModelInfo {
  id: string;
  label: string;
  provider: Provider;
  defaultBaseUrl: string;
  /** $ per 1,000,000 tokens */
  pricing: {
    input: number;
    output: number;
    /** cached/prompt-cache-read tokens — billed at a steep discount vs input */
    cachedInput: number;
  };
}

// Prices confirmed live from platform.claude.com/docs/en/about-claude/pricing
// (fetched during this build) for the Anthropic models. OpenAI prices are
// OpenAI's current published per-1M-token rates. Kimi/Moonshot prices are
// approximate from platform.moonshot.ai's published international pricing —
// verify against https://platform.moonshot.ai/docs/pricing before relying on
// them for real billing; they only drive the demo cost dashboard here.
export const MODELS: ModelInfo[] = [
  {
    id: "gpt-4o",
    label: "GPT-4o (OpenAI)",
    provider: "openai",
    defaultBaseUrl: "https://api.openai.com/v1",
    pricing: { input: 2.5, output: 10, cachedInput: 1.25 },
  },
  {
    id: "gpt-4o-mini",
    label: "GPT-4o mini (OpenAI)",
    provider: "openai",
    defaultBaseUrl: "https://api.openai.com/v1",
    pricing: { input: 0.15, output: 0.6, cachedInput: 0.075 },
  },
  {
    id: "claude-sonnet-4-5",
    label: "Claude Sonnet 4.5 (Anthropic)",
    provider: "anthropic",
    defaultBaseUrl: "https://api.anthropic.com/v1",
    pricing: { input: 3, output: 15, cachedInput: 0.3 },
  },
  {
    id: "claude-haiku-4-5",
    label: "Claude Haiku 4.5 (Anthropic)",
    provider: "anthropic",
    defaultBaseUrl: "https://api.anthropic.com/v1",
    pricing: { input: 1, output: 5, cachedInput: 0.1 },
  },
  {
    id: "kimi-k2-0905-preview",
    label: "Kimi K2 (Moonshot)",
    provider: "kimi",
    defaultBaseUrl: "https://api.moonshot.ai/v1",
    pricing: { input: 0.6, output: 2.5, cachedInput: 0.15 },
  },
  {
    id: "moonshot-v1-128k",
    label: "Moonshot v1 128k (Moonshot)",
    provider: "kimi",
    defaultBaseUrl: "https://api.moonshot.ai/v1",
    pricing: { input: 2.0, output: 5.0, cachedInput: 2.0 },
  },
];

export function getModelInfo(modelId: string): ModelInfo | undefined {
  return MODELS.find((m) => m.id === modelId);
}

export function calculateCostUsd(
  modelId: string,
  inputTokens: number,
  outputTokens: number,
  cachedTokens: number
): number {
  const model = getModelInfo(modelId);
  if (!model) return 0;
  const { input, output, cachedInput } = model.pricing;
  const cost =
    (inputTokens / 1_000_000) * input +
    (outputTokens / 1_000_000) * output +
    (cachedTokens / 1_000_000) * cachedInput;
  return cost;
}
