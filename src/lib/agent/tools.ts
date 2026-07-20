import type { ToolDefinition } from "@/lib/llm/types";
import { webSearch } from "@/lib/tools/webSearch";
import { fetchPage } from "@/lib/tools/fetchPage";
import { generatePdfReport } from "@/lib/tools/generatePdf";

export const TOOL_DEFINITIONS: ToolDefinition[] = [
  {
    name: "web_search",
    description:
      "Search the web for up-to-date information. Returns the top results with title, URL, and a short snippet. Use this to find sources before writing an answer or report.",
    parameters: {
      type: "object",
      properties: {
        query: { type: "string", description: "The search query" },
      },
      required: ["query"],
    },
  },
  {
    name: "fetch_page",
    description:
      "Fetch a web page by URL and return its readable text content (truncated). Use this to read a source found via web_search in more depth.",
    parameters: {
      type: "object",
      properties: {
        url: { type: "string", description: "The full URL of the page to fetch" },
      },
      required: ["url"],
    },
  },
  {
    name: "generate_pdf_report",
    description:
      "Generate a downloadable PDF report from Markdown content (headings with #, bullet lists with -, bold with **text**). Use this only when the user asked for a report, document, or PDF artifact. Returns a download URL that will be shown to the user as an attachment — do not repeat the full report text again in your final chat reply, just summarize briefly and reference the attached report.",
    parameters: {
      type: "object",
      properties: {
        title: { type: "string", description: "Report title" },
        markdown_content: {
          type: "string",
          description: "The full report body in Markdown",
        },
      },
      required: ["title", "markdown_content"],
    },
  },
];

export interface ToolExecutionContext {
  userId: string;
}

export interface ToolExecutionResult {
  resultText: string;
  artifact?: { type: "pdf"; title: string; url: string };
  statusLabel: string;
}

export async function executeTool(
  name: string,
  args: Record<string, unknown>,
  ctx: ToolExecutionContext
): Promise<ToolExecutionResult> {
  switch (name) {
    case "web_search": {
      const query = String(args.query ?? "");
      const results = await webSearch(query);
      return {
        statusLabel: `Searching: ${query}`,
        resultText: JSON.stringify(results, null, 2),
      };
    }
    case "fetch_page": {
      const url = String(args.url ?? "");
      const text = await fetchPage(url);
      return {
        statusLabel: `Reading: ${url}`,
        resultText: text,
      };
    }
    case "generate_pdf_report": {
      const title = String(args.title ?? "Report");
      const markdown = String(args.markdown_content ?? "");
      const { url } = await generatePdfReport(title, markdown, ctx.userId);
      return {
        statusLabel: `Generating report: ${title}`,
        resultText: `Report generated and uploaded. Download URL: ${url}`,
        artifact: { type: "pdf", title, url },
      };
    }
    default:
      return {
        statusLabel: `Unknown tool: ${name}`,
        resultText: `Error: unknown tool "${name}"`,
      };
  }
}
