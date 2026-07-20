import { callLLM } from "@/lib/llm/router";
import type { AgentMessage, LLMConfig, LLMUsage } from "@/lib/llm/types";
import { TOOL_DEFINITIONS, executeTool } from "./tools";

const MAX_ITERATIONS = 8;

const SYSTEM_PROMPT = `You are MicroManus, a meticulous deep-research AI agent.

You operate in a loop: think about what information you need, call tools to gather it, observe the results, and repeat until you have enough grounded information to answer well. Don't guess at facts you can look up.

Tools available:
- web_search(query): search the web for sources
- fetch_page(url): read the full text of a specific page found via search
- generate_pdf_report(title, markdown_content): render a downloadable PDF report

Guidelines:
- For research questions, search multiple times with varied queries and read at least a couple of the most relevant sources before answering.
- Always cite sources by URL in your final answer.
- Only call generate_pdf_report when the user actually asked for a report, document, or PDF. When you do, write a complete, well-structured Markdown report (use # / ## headings and - bullet lists), then in your final chat reply give a short summary and refer to the attached report — do not repeat the entire report text in the chat reply.
- Keep your final chat answer well-organized and concise; use the PDF for length, not the chat.
- If a tool call fails, try a different query/URL or proceed with what you have rather than looping forever.`;

export type AgentEvent =
  | { type: "status"; message: string }
  | { type: "usage"; usage: LLMUsage; model: string }
  | { type: "artifact"; artifact: { type: "pdf"; title: string; url: string } };

export interface AgentLoopResult {
  finalContent: string;
  artifacts: { type: "pdf"; title: string; url: string }[];
}

export async function runAgentLoop(
  config: LLMConfig,
  conversation: AgentMessage[],
  userId: string,
  onEvent: (event: AgentEvent) => void | Promise<void>
): Promise<AgentLoopResult> {
  const messages: AgentMessage[] = [
    { role: "system", content: SYSTEM_PROMPT },
    ...conversation,
  ];

  const artifacts: { type: "pdf"; title: string; url: string }[] = [];

  for (let iteration = 0; iteration < MAX_ITERATIONS; iteration++) {
    const result = await callLLM(config, messages, TOOL_DEFINITIONS);

    await onEvent({ type: "usage", usage: result.usage, model: config.model });

    if (!result.toolCalls || result.toolCalls.length === 0) {
      return { finalContent: result.content ?? "", artifacts };
    }

    messages.push({
      role: "assistant",
      content: result.content,
      toolCalls: result.toolCalls,
    });

    for (const call of result.toolCalls) {
      try {
        const toolResult = await executeTool(call.name, call.arguments, { userId });
        await onEvent({ type: "status", message: toolResult.statusLabel });
        if (toolResult.artifact) {
          artifacts.push(toolResult.artifact);
          await onEvent({ type: "artifact", artifact: toolResult.artifact });
        }
        messages.push({
          role: "tool",
          toolCallId: call.id,
          name: call.name,
          content: toolResult.resultText.slice(0, 12000),
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : "Tool call failed";
        await onEvent({ type: "status", message: `Tool error: ${message}` });
        messages.push({
          role: "tool",
          toolCallId: call.id,
          name: call.name,
          content: `Error: ${message}`,
        });
      }
    }
  }

  return {
    finalContent:
      "I reached the maximum number of research steps for this turn. Here is what I found so far — feel free to ask me to continue.",
    artifacts,
  };
}
