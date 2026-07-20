import Anthropic from "@anthropic-ai/sdk";
import type { AgentMessage, LLMConfig, LLMResult, ToolCall, ToolDefinition } from "./types";

type AnthropicContentBlockParam =
  | Anthropic.TextBlockParam
  | Anthropic.ToolUseBlockParam
  | Anthropic.ToolResultBlockParam;

function toAnthropicMessages(messages: AgentMessage[]): {
  system: Anthropic.TextBlockParam[];
  messages: Anthropic.MessageParam[];
} {
  const systemParts: string[] = [];
  const out: Anthropic.MessageParam[] = [];

  for (const m of messages) {
    if (m.role === "system") {
      systemParts.push(m.content);
      continue;
    }
    if (m.role === "user") {
      out.push({ role: "user", content: [{ type: "text", text: m.content }] });
      continue;
    }
    if (m.role === "assistant") {
      const content: AnthropicContentBlockParam[] = [];
      if (m.content) content.push({ type: "text", text: m.content });
      for (const tc of m.toolCalls ?? []) {
        content.push({ type: "tool_use", id: tc.id, name: tc.name, input: tc.arguments });
      }
      out.push({ role: "assistant", content });
      continue;
    }
    // role === 'tool' — merge consecutive tool results into one user message
    const last = out[out.length - 1];
    const block: Anthropic.ToolResultBlockParam = {
      type: "tool_result",
      tool_use_id: m.toolCallId,
      content: m.content,
    };
    if (last && last.role === "user" && Array.isArray(last.content)) {
      (last.content as AnthropicContentBlockParam[]).push(block);
    } else {
      out.push({ role: "user", content: [block] });
    }
  }

  // Prompt caching: the system prompt (and tools, which render just before it
  // in the API's prefix order) is byte-identical on every call — both across
  // the up-to-8 iterations of a single research loop and across later turns
  // in the same thread. Marking it cacheable means only the first call in a
  // thread pays full price for it; every later call reads it at ~10% cost.
  const system: Anthropic.TextBlockParam[] =
    systemParts.length > 0
      ? [{ type: "text", text: systemParts.join("\n\n"), cache_control: { type: "ephemeral" } }]
      : [];

  // Also mark the last content block of the conversation so far as a second
  // breakpoint. Within one research loop the tool-call history keeps growing
  // turn to turn — caching up to "everything so far" lets each new iteration
  // reuse the previous iteration's prefix instead of reprocessing it whole.
  const lastMessage = out[out.length - 1];
  if (lastMessage && Array.isArray(lastMessage.content) && lastMessage.content.length > 0) {
    const blocks = lastMessage.content as AnthropicContentBlockParam[];
    blocks[blocks.length - 1].cache_control = { type: "ephemeral" };
  }

  return { system, messages: out };
}

export async function callAnthropic(
  config: LLMConfig,
  messages: AgentMessage[],
  tools: ToolDefinition[]
): Promise<LLMResult> {
  const client = new Anthropic({ apiKey: config.apiKey, baseURL: config.baseUrl });
  const { system, messages: anthropicMessages } = toAnthropicMessages(messages);

  const response = await client.messages.create({
    model: config.model,
    max_tokens: 4096,
    system: system.length > 0 ? system : undefined,
    messages: anthropicMessages,
    tools: tools.map((t) => ({
      name: t.name,
      description: t.description,
      input_schema: t.parameters as Anthropic.Tool.InputSchema,
    })),
  });

  if (!response.content || response.content.length === 0) {
    throw new Error("The provider returned an empty response with no content.");
  }

  let content: string | null = null;
  const toolCalls: ToolCall[] = [];

  for (const block of response.content) {
    if (block.type === "text") {
      content = (content ?? "") + block.text;
    } else if (block.type === "tool_use") {
      toolCalls.push({
        id: block.id,
        name: block.name,
        arguments: (block.input ?? {}) as Record<string, unknown>,
      });
    }
  }

  return {
    content,
    toolCalls: toolCalls.length > 0 ? toolCalls : null,
    usage: {
      inputTokens: response.usage.input_tokens + (response.usage.cache_creation_input_tokens ?? 0),
      outputTokens: response.usage.output_tokens,
      cachedTokens: response.usage.cache_read_input_tokens ?? 0,
    },
  };
}

export async function testAnthropic(config: LLMConfig): Promise<void> {
  const client = new Anthropic({ apiKey: config.apiKey, baseURL: config.baseUrl });
  await client.messages.create({
    model: config.model,
    max_tokens: 1,
    messages: [{ role: "user", content: "Hi" }],
  });
}
