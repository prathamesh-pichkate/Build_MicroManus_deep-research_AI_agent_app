export interface ToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

export type AgentMessage =
  | { role: "system"; content: string }
  | { role: "user"; content: string }
  | { role: "assistant"; content: string | null; toolCalls?: ToolCall[] }
  | { role: "tool"; toolCallId: string; name: string; content: string };

export interface ToolDefinition {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface LLMUsage {
  inputTokens: number;
  outputTokens: number;
  cachedTokens: number;
}

export interface LLMResult {
  content: string | null;
  toolCalls: ToolCall[] | null;
  usage: LLMUsage;
}

export interface LLMConfig {
  provider: "openai" | "anthropic" | "kimi";
  baseUrl: string;
  apiKey: string;
  model: string;
}
