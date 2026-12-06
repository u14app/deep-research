// What the WebRouter proxy lets through: the MCP handshake and the search
// call, nothing else. The server also takes commands that change its state
// (a budget, for one, can stop every search), so anything else is refused.

const SEARCH_ARGUMENTS = new Set(["query", "max_results", "data_apis"]);

type JsonObject = Record<string, unknown>;

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isId(value: unknown) {
  return typeof value === "string" || typeof value === "number";
}

function searchCall(params: unknown) {
  if (!isObject(params) || params.name !== "search") return null;
  const args = params.arguments;
  if (!isObject(args) || typeof args.query !== "string") return null;
  if (!Object.keys(args).every((name) => SEARCH_ARGUMENTS.has(name))) {
    return null;
  }
  if ("max_results" in args && typeof args.max_results !== "number") {
    return null;
  }
  if ("data_apis" in args && args.data_apis !== false) return null;
  return { name: "search", arguments: args };
}

// The body to forward, rebuilt from the allowed fields only, or null to refuse.
export function allowedWebRouterMessage(body: string): string | null {
  let message: unknown;
  try {
    message = JSON.parse(body);
  } catch {
    return null;
  }
  // One message per request: a JSON-RPC batch is an array, and is refused.
  if (!isObject(message) || message.jsonrpc !== "2.0") return null;

  switch (message.method) {
    case "initialize":
      if (!isId(message.id) || !isObject(message.params)) return null;
      return JSON.stringify({
        jsonrpc: "2.0",
        id: message.id,
        method: "initialize",
        params: message.params,
      });
    case "notifications/initialized":
      if ("id" in message) return null;
      return JSON.stringify({
        jsonrpc: "2.0",
        method: "notifications/initialized",
      });
    case "tools/call": {
      const params = searchCall(message.params);
      if (!isId(message.id) || !params) return null;
      return JSON.stringify({
        jsonrpc: "2.0",
        id: message.id,
        method: "tools/call",
        params,
      });
    }
    default:
      return null;
  }
}
