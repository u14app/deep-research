// A client for the keyless, search-only WebRouter endpoint in
// scripts/webrouter-search.py (`uv run scripts/webrouter-search.py`).
// WebRouter is a Python library, so the app calls that small local server
// instead of bundling it. Plain fetch, so it runs in the browser, on the
// edge runtime and in Node alike.

type WebRouterResult = {
  url?: string;
  title?: string;
  content?: string;
};

type WebRouterResponse = {
  results?: WebRouterResult[];
  error?: string;
};

export async function webRouterSearch(
  baseURL: string,
  query: string,
  maxResult: number,
  apiKey?: string
): Promise<Source[]> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (apiKey) headers["Authorization"] = `Bearer ${apiKey}`;

  let response: Response;
  try {
    response = await fetch(`${baseURL}/search`, {
      method: "POST",
      headers,
      credentials: "omit",
      body: JSON.stringify({ query, max_results: maxResult }),
    });
  } catch (error) {
    throw new Error(
      `WebRouter search endpoint not reachable at ${baseURL}. Start it with: ` +
        `uv run scripts/webrouter-search.py ` +
        `(${error instanceof Error ? error.message : error})`
    );
  }
  const data: WebRouterResponse = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(
      data.error || `WebRouter search endpoint answered ${response.status}`
    );
  }
  return (data.results || [])
    .filter((item) => item.url)
    .map((item) => ({
      url: item.url as string,
      title: item.title,
      content: item.content || "",
    }));
}
