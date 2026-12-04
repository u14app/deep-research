// A minimal client for WebRouter's MCP server over streamable HTTP
// (`WEB_ROUTER_MCP_CWD_ENV=off uvx --from "webrouter[mcp]>=0.17,<0.18" web-router-mcp --transport http`).
// WebRouter is a Python library, so the app talks to its local server
// instead of bundling it. Plain fetch, so it runs in the browser, on the
// edge runtime and in Node alike.

const PROTOCOL_VERSION = "2025-03-26";
// One session per server, reused across searches; opened again if the
// server restarted and no longer knows it.
const sessions = new Map<string, string>();

type WebRouterResult = {
  url?: string;
  title?: string;
  content?: string;
};

type JsonRpcResponse = {
  result?: {
    isError?: boolean;
    content?: { type: string; text?: string }[];
    structuredContent?: { results?: WebRouterResult[] };
  };
  error?: { code: number; message: string };
};

function rpcHeaders(apiKey?: string, sessionId?: string) {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json, text/event-stream",
    "Mcp-Protocol-Version": PROTOCOL_VERSION,
  };
  if (apiKey) headers["Authorization"] = `Bearer ${apiKey}`;
  if (sessionId) headers["Mcp-Session-Id"] = sessionId;
  return headers;
}

// The server answers either with JSON or with one server-sent event.
async function readMessage(response: Response): Promise<JsonRpcResponse> {
  const text = await response.text();
  if (!text) throw new Error("WebRouter server sent an empty response");
  if (!response.headers.get("Content-Type")?.includes("text/event-stream")) {
    return JSON.parse(text);
  }
  const data = text
    .split("\n")
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice(5).trim())
    .join("");
  return JSON.parse(data);
}

async function openSession(baseURL: string, apiKey?: string) {
  const response = await fetch(baseURL, {
    method: "POST",
    headers: rpcHeaders(apiKey),
    credentials: "omit",
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: {},
        clientInfo: { name: "deep-research", version: "1.0.0" },
      },
    }),
  });
  if (!response.ok) {
    throw new Error(`WebRouter server answered ${response.status}`);
  }
  await readMessage(response);
  const sessionId = response.headers.get("Mcp-Session-Id") || "";
  await fetch(baseURL, {
    method: "POST",
    headers: rpcHeaders(apiKey, sessionId),
    credentials: "omit",
    body: JSON.stringify({
      jsonrpc: "2.0",
      method: "notifications/initialized",
    }),
  });
  sessions.set(baseURL, sessionId);
  return sessionId;
}

async function callSearch(
  baseURL: string,
  sessionId: string,
  query: string,
  maxResult: number,
  apiKey?: string
) {
  return fetch(baseURL, {
    method: "POST",
    headers: rpcHeaders(apiKey, sessionId),
    credentials: "omit",
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 2,
      method: "tools/call",
      params: {
        name: "search",
        arguments: { query, max_results: maxResult, data_apis: false },
      },
    }),
  });
}

async function searchOnce(
  baseURL: string,
  query: string,
  maxResult: number,
  apiKey?: string
): Promise<JsonRpcResponse> {
  const sessionId =
    sessions.get(baseURL) ?? (await openSession(baseURL, apiKey));
  const response = await callSearch(
    baseURL,
    sessionId,
    query,
    maxResult,
    apiKey
  );
  if (!response.ok) {
    throw new Error(`WebRouter server answered ${response.status}`);
  }
  return readMessage(response);
}

export async function webRouterSearch(
  baseURL: string,
  query: string,
  maxResult: number,
  apiKey?: string
): Promise<Source[]> {
  let message: JsonRpcResponse;
  try {
    message = await searchOnce(baseURL, query, maxResult, apiKey);
  } catch {
    // A restarted server no longer knows the session, and a connection kept
    // alive to the old process is reset: start again once, on a new session.
    sessions.delete(baseURL);
    try {
      message = await searchOnce(baseURL, query, maxResult, apiKey);
    } catch (error) {
      sessions.delete(baseURL);
      throw new Error(
        `WebRouter server not reachable at ${baseURL}. Start it with: ` +
          `WEB_ROUTER_MCP_CWD_ENV=off uvx --from "webrouter[mcp]>=0.17,<0.18" web-router-mcp --transport http ` +
          `(${error instanceof Error ? error.message : error})`
      );
    }
  }
  const { result, error } = message;
  if (error) throw new Error(error.message);
  if (!result || result.isError) {
    throw new Error(result?.content?.[0]?.text || "WebRouter search failed");
  }
  return (result.structuredContent?.results || [])
    .filter((item) => item.url)
    .map((item) => ({
      url: item.url as string,
      title: item.title,
      content: item.content || "",
    }));
}
