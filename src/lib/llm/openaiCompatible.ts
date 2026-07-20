import OpenAI from "openai";
import type { AgentMessage, LLMConfig, LLMResult, ToolCall, ToolDefinition } from "./types";

function toOpenAiMessages(
  messages: AgentMessage[]
): OpenAI.Chat.Completions.ChatCompletionMessageParam[] {
  return messages.map((m) => {
    if (m.role === "system") return { role: "system", content: m.content };
    if (m.role === "user") return { role: "user", content: m.content };
    if (m.role === "tool") {
      return { role: "tool", tool_call_id: m.toolCallId, content: m.content };
    }
    // assistant
    return {
      role: "assistant",
      content: m.content,
      tool_calls: m.toolCalls?.map((tc) => ({
        id: tc.id,
        type: "function" as const,
        function: { name: tc.name, arguments: JSON.stringify(tc.arguments) },
      })),
    };
  });
}

export async function callOpenAiCompatible(
  config: LLMConfig,
  messages: AgentMessage[],
  tools: ToolDefinition[]
): Promise<LLMResult> {
  const client = new OpenAI({ apiKey: config.apiKey, baseURL: config.baseUrl });

  const response = await client.chat.completions.create({
    model: config.model,
    max_tokens: 4096,
    messages: toOpenAiMessages(messages),
    tools: tools.map((t) => ({
      type: "function" as const,
      function: { name: t.name, description: t.description, parameters: t.parameters },
    })),
  });

  const choice = response.choices?.[0];
  if (!choice) {
    throw new Error("The provider returned an empty response with no choices.");
  }
  const message = choice.message;

  const toolCalls: ToolCall[] | null = message.tool_calls
    ? message.tool_calls
        .filter((tc): tc is OpenAI.Chat.Completions.ChatCompletionMessageToolCall =>
          tc.type === "function"
        )
        .map((tc) => ({
          id: tc.id,
          name: tc.function.name,
          arguments: safeParseJson(tc.function.arguments),
        }))
    : null;

  const usage = response.usage;
  const cachedTokens = usage?.prompt_tokens_details?.cached_tokens ?? 0;

  return {
    content: message.content ?? null,
    toolCalls: toolCalls && toolCalls.length > 0 ? toolCalls : null,
    usage: {
      inputTokens: Math.max((usage?.prompt_tokens ?? 0) - cachedTokens, 0),
      outputTokens: usage?.completion_tokens ?? 0,
      cachedTokens,
    },
  };
}

function safeParseJson(raw: string): Record<string, unknown> {
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

export async function testOpenAiCompatible(config: LLMConfig): Promise<void> {
  const client = new OpenAI({ apiKey: config.apiKey, baseURL: config.baseUrl });
  await client.chat.completions.create({
    model: config.model,
    max_tokens: 1,
    messages: [{ role: "user", content: "Hi" }],
  });
}
