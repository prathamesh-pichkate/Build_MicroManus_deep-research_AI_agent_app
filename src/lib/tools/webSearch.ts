export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
}

// Serper (serper.dev) — a Google Search API wrapper. Chosen over Brave Search
// because Brave requires a credit card even for its free tier; Serper gives
// 2,500 free queries on signup with no card required.
export async function webSearch(query: string): Promise<SearchResult[]> {
  const apiKey = process.env.SERPER_API_KEY;
  if (!apiKey) {
    throw new Error("SERPER_API_KEY is not configured on the server");
  }

  const res = await fetch("https://google.serper.dev/search", {
    method: "POST",
    headers: {
      "X-API-KEY": apiKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ q: query, num: 8 }),
  });

  if (!res.ok) {
    throw new Error(`Serper API error: ${res.status}`);
  }

  const data = await res.json();
  const results = (data?.organic ?? []) as Array<{
    title?: string;
    link?: string;
    snippet?: string;
  }>;

  return results.slice(0, 8).map((r) => ({
    title: r.title ?? "",
    url: r.link ?? "",
    snippet: r.snippet ?? "",
  }));
}
