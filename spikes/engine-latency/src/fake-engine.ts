// A scripted stand-in for `claude -p`, for tests and `--engine fake`.
//
// Usage: node fake-engine.ts <mcp-config.json> <prompt>
// Starts the server from the config, runs a fixed tool sequence for the task
// the prompt describes, and prints stream-json lines shaped like Claude's.
// FAKE_THINK_MS sets the pause before each tool call (default 50).

import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { SERVER_NAME } from "./mcp.ts";

interface ServerConfig {
  command: string;
  args: string[];
  env?: Record<string, string>;
}

type Call = [name: string, args: Record<string, unknown>];

export function scriptFor(prompt: string): Call[] {
  if (prompt.includes("Hello from Skyarc")) {
    return [
      ["screenshot", {}],
      ["click", { x: 500, y: 500 }],
      ["type_text", { text: "Hello from Skyarc" }],
      ["screenshot", {}],
    ];
  }
  if (prompt.includes("one, two and three")) {
    return [
      ["screenshot", {}],
      ["click", { x: 500, y: 500 }],
      ["press_key", { keys: "ctrl+a" }],
      ["type_text", { text: "one\ntwo\nthree" }],
      ["screenshot", {}],
    ];
  }
  return [
    ["screenshot", {}],
    ["click", { x: 60, y: 60 }],
    ["screenshot", {}],
    ["click", { x: 90, y: 300 }],
    ["type_text", { text: "done" }],
    ["screenshot", {}],
  ];
}

async function main(): Promise<void> {
  const [configPath, prompt] = process.argv.slice(2);
  if (!configPath || !prompt) throw new Error("usage: fake-engine.ts <mcp-config.json> <prompt>");
  const config = JSON.parse(readFileSync(configPath, "utf8")) as {
    mcpServers: Record<string, ServerConfig>;
  };
  const server = config.mcpServers[SERVER_NAME];
  if (!server) throw new Error(`no "${SERVER_NAME}" server in ${configPath}`);
  const think = Number(process.env.FAKE_THINK_MS ?? "50");
  const started = Date.now();

  const child = spawn(server.command, server.args, {
    env: { ...process.env, ...server.env },
    stdio: ["pipe", "pipe", "inherit"],
  });
  const pending = new Map<
    number,
    { resolve: (result: Record<string, unknown>) => void; reject: (e: Error) => void }
  >();
  createInterface({ input: child.stdout }).on("line", (line) => {
    const message = JSON.parse(line) as {
      id: number;
      result?: Record<string, unknown>;
      error?: unknown;
    };
    pending.get(message.id)?.resolve(message.result ?? { error: message.error });
    pending.delete(message.id);
  });
  let serverExited = false;
  child.on("exit", (code) => {
    serverExited = true;
    // Without this, a dead server leaves the requests pending and node exits 0.
    for (const { reject } of pending.values())
      reject(new Error(`server exited (code ${String(code)})`));
    pending.clear();
  });
  let nextId = 1;
  const request = (method: string, params: Record<string, unknown> = {}) =>
    new Promise<Record<string, unknown>>((resolve, reject) => {
      if (serverExited) {
        reject(new Error("server is not running"));
        return;
      }
      const id = nextId++;
      pending.set(id, { resolve, reject });
      child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
    });

  await request("initialize", {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "fake", version: "0" },
  });
  child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" })}\n`);
  await request("tools/list");
  const out = (line: unknown) => process.stdout.write(`${JSON.stringify(line)}\n`);
  out({
    type: "system",
    subtype: "init",
    model: "fake",
    mcp_servers: [{ name: SERVER_NAME, status: "connected" }],
  });

  let errors = 0;
  for (const [name, args] of scriptFor(prompt)) {
    await new Promise((resolve) => setTimeout(resolve, think));
    const result = await request("tools/call", { name, arguments: args });
    if (result.isError === true) errors++;
  }
  child.stdin.end();
  out({
    type: "result",
    subtype: "success",
    is_error: errors > 0,
    num_turns: scriptFor(prompt).length + 1,
    duration_ms: Date.now() - started,
    duration_api_ms: 0,
    total_cost_usd: 0,
    usage: {
      input_tokens: 0,
      output_tokens: 0,
      cache_read_input_tokens: 0,
      cache_creation_input_tokens: 0,
    },
    result: errors > 0 ? `${errors} tool calls failed.` : "Done.",
  });
}

main().catch((cause: unknown) => {
  process.stderr.write(
    `fake engine failed: ${cause instanceof Error ? cause.message : String(cause)}\n`,
  );
  process.exitCode = 1;
});
