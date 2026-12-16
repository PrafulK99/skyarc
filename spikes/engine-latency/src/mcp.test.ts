import assert from "node:assert/strict";
import { test } from "node:test";
import { handleLine, type Tool } from "./mcp.ts";

const echo: Tool = {
  name: "echo",
  description: "Echo the text back.",
  inputSchema: { type: "object" },
  call: async (args) => ({ content: [{ type: "text", text: String(args.text) }] }),
};
const broken: Tool = {
  name: "broken",
  description: "Always throws.",
  inputSchema: { type: "object" },
  call: async () => {
    throw new Error("boom");
  },
};

async function reply(message: unknown): Promise<Record<string, unknown>> {
  const line = await handleLine(JSON.stringify(message), [echo, broken]);
  assert.ok(line !== undefined, "expected a reply");
  return JSON.parse(line) as Record<string, unknown>;
}

test("initialize echoes the client's protocol version and offers tools", async () => {
  const r = await reply({
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: { protocolVersion: "2025-03-26" },
  });
  assert.deepEqual(r.result, {
    protocolVersion: "2025-03-26",
    capabilities: { tools: {} },
    serverInfo: { name: "spike", version: "0.0.0" },
  });
});

test("notifications get no reply", async () => {
  assert.equal(
    await handleLine(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }), [
      echo,
    ]),
    undefined,
  );
});

test("tools/list hides the handler", async () => {
  const r = await reply({ jsonrpc: "2.0", id: 2, method: "tools/list" });
  assert.deepEqual(r.result, {
    tools: [
      { name: "echo", description: "Echo the text back.", inputSchema: { type: "object" } },
      { name: "broken", description: "Always throws.", inputSchema: { type: "object" } },
    ],
  });
});

test("tools/call runs the tool", async () => {
  const r = await reply({
    jsonrpc: "2.0",
    id: 3,
    method: "tools/call",
    params: { name: "echo", arguments: { text: "hi" } },
  });
  assert.deepEqual(r.result, { content: [{ type: "text", text: "hi" }] });
});

test("a throwing tool becomes an error result, not a protocol error", async () => {
  const r = await reply({
    jsonrpc: "2.0",
    id: 4,
    method: "tools/call",
    params: { name: "broken" },
  });
  assert.deepEqual(r.result, { content: [{ type: "text", text: "boom" }], isError: true });
});

test("unknown tools, unknown methods and bad JSON are protocol errors", async () => {
  const unknownTool = await reply({
    jsonrpc: "2.0",
    id: 5,
    method: "tools/call",
    params: { name: "nope" },
  });
  assert.equal((unknownTool.error as { code: number }).code, -32602);
  const unknownMethod = await reply({ jsonrpc: "2.0", id: 6, method: "resources/list" });
  assert.equal((unknownMethod.error as { code: number }).code, -32601);
  const bad = JSON.parse((await handleLine("{not json", [echo])) ?? "{}") as {
    error: { code: number };
  };
  assert.equal(bad.error.code, -32700);
});
