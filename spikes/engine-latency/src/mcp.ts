// Minimal MCP server over stdio: newline-delimited JSON-RPC 2.0.
//
// Throwaway spike code (P0.8). It implements only what `claude -p` needs to
// list and call tools: initialize, ping, tools/list, tools/call. The real
// server in `agent/` will use a maintained MCP implementation.

export const SERVER_NAME = "spike";
export const DEFAULT_PROTOCOL_VERSION = "2025-06-18";

/** One content block in a tool result. */
export type Content =
  { type: "text"; text: string } | { type: "image"; data: string; mimeType: string };

/** What a tool handler returns. */
export interface ToolResult {
  content: Content[];
  isError?: boolean;
}

/** A tool the server offers. */
export interface Tool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  call(args: Record<string, unknown>): Promise<ToolResult>;
}

interface Request {
  jsonrpc: "2.0";
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

type Response =
  | { jsonrpc: "2.0"; id: string | number | null; result: unknown }
  | { jsonrpc: "2.0"; id: string | number | null; error: { code: number; message: string } };

const PARSE_ERROR = -32700;
const INVALID_REQUEST = -32600;
const METHOD_NOT_FOUND = -32601;
const INVALID_PARAMS = -32602;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function error(id: Request["id"], code: number, message: string): Response {
  return { jsonrpc: "2.0", id: id ?? null, error: { code, message } };
}

/**
 * Handle one raw line from the client. Returns the line to send back, or
 * `undefined` for notifications, which get no reply.
 */
export async function handleLine(
  line: string,
  tools: readonly Tool[],
): Promise<string | undefined> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(line);
  } catch {
    return JSON.stringify(error(null, PARSE_ERROR, "parse error"));
  }
  if (!isRecord(parsed) || parsed.jsonrpc !== "2.0" || typeof parsed.method !== "string") {
    return JSON.stringify(error(null, INVALID_REQUEST, "invalid request"));
  }
  const request = parsed as unknown as Request;
  const isNotification = request.id === undefined;
  const response = await dispatch(request, tools);
  return isNotification ? undefined : JSON.stringify(response);
}

async function dispatch(request: Request, tools: readonly Tool[]): Promise<Response> {
  const id = request.id ?? null;
  switch (request.method) {
    case "initialize": {
      const requested = request.params?.protocolVersion;
      return {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: typeof requested === "string" ? requested : DEFAULT_PROTOCOL_VERSION,
          capabilities: { tools: {} },
          serverInfo: { name: SERVER_NAME, version: "0.0.0" },
        },
      };
    }
    case "ping":
      return { jsonrpc: "2.0", id, result: {} };
    case "tools/list":
      return {
        jsonrpc: "2.0",
        id,
        result: {
          tools: tools.map(({ name, description, inputSchema }) => ({
            name,
            description,
            inputSchema,
          })),
        },
      };
    case "tools/call": {
      const name = request.params?.name;
      const args = request.params?.arguments ?? {};
      const tool = tools.find((t) => t.name === name);
      if (tool === undefined) {
        return error(id, INVALID_PARAMS, `unknown tool: ${String(name)}`);
      }
      if (!isRecord(args)) {
        return error(id, INVALID_PARAMS, "arguments must be an object");
      }
      try {
        return { jsonrpc: "2.0", id, result: await tool.call(args) };
      } catch (cause) {
        const message = cause instanceof Error ? cause.message : String(cause);
        return {
          jsonrpc: "2.0",
          id,
          result: { content: [{ type: "text", text: message }], isError: true },
        };
      }
    }
    default:
      return error(id, METHOD_NOT_FOUND, `method not found: ${request.method}`);
  }
}
