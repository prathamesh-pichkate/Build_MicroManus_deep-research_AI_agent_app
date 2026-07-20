import { callAnthropic, testAnthropic } from "./anthropic";
import { callOpenAiCompatible, testOpenAiCompatible } from "./openaiCompatible";
import type { AgentMessage, LLMConfig, LLMResult, ToolDefinition } from "./types";

function isAnthropic(config: LLMConfig): boolean {
  return config.provider === "anthropic" || config.baseUrl.toLowerCase().includes("anthropic");
}

export async function callLLM(
  config: LLMConfig,
  messages: AgentMessage[],
  tools: ToolDefinition[]
): Promise<LLMResult> {
  if (isAnthropic(config)) {
    return callAnthropic(config, messages, tools);
  }
  return callOpenAiCompatible(config, messages, tools);
}

export async function testConnection(config: LLMConfig): Promise<void> {
  if (isAnthropic(config)) {
    return testAnthropic(config);
  }
  return testOpenAiCompatible(config);
}

export type { AgentMessage, LLMConfig, LLMResult, ToolDefinition } from "./types";
