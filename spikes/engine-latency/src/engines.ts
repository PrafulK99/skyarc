// Tasks and engine command lines for the spike.

import { fileURLToPath } from "node:url";
import { SERVER_NAME } from "./mcp.ts";

export const TOOL_NAMES = ["screenshot", "click", "type_text", "press_key"] as const;

export interface Task {
  id: string;
  /** Fewest tool calls that can do it (no screenshot before an obvious first click). */
  minSteps: number;
  prompt: string;
  /** What Notepad must contain afterwards, line breaks as \n, trailing ones ignored. */
  expected: string;
}

const RULES =
  "A Notepad window is open on screen, showing its menu bar and text area. Use only the screenshot, click, " +
  "type_text and press_key tools; they act on that Notepad window only. Do not save the file. " +
  "When the task is done, take a screenshot to confirm, then stop and reply with one short sentence.";

export const TASKS: readonly Task[] = [
  {
    id: "type",
    minSteps: 3,
    prompt: `${RULES}\n\nTask: click inside Notepad's text area, then type exactly: Hello from Skyarc`,
    expected: "Hello from Skyarc",
  },
  {
    id: "lines",
    minSteps: 4,
    prompt: `${RULES}\n\nTask: replace everything in Notepad with three lines reading one, two and three, each on its own line. Click the text area and select all with ctrl+a first.`,
    expected: "one\ntwo\nthree",
  },
  {
    id: "menu",
    minSteps: 5,
    prompt: `${RULES}\n\nTask: using the mouse, open Notepad's Edit menu and choose Select all. Then type the word: done`,
    expected: "done",
  },
];

/** Normalise Notepad's text for comparison: \r\n and \r become \n, trailing breaks dropped. */
export function normaliseText(text: string): string {
  return text.replace(/\r\n?/g, "\n").replace(/\n+$/, "");
}

export interface RunOptions {
  prompt: string;
  mcpConfigPath: string;
  maxTurns: number;
  model?: string;
}

export interface EngineSpec {
  id: string;
  command: string;
  /** False until the command line has been checked against the real CLI. */
  verified: boolean;
  args(options: RunOptions): string[];
}

/** `--mcp-config` file content: launches this spike's server with node. */
export function mcpConfig(env: Record<string, string>): string {
  const server = fileURLToPath(new URL("./server.ts", import.meta.url));
  return JSON.stringify(
    {
      mcpServers: {
        [SERVER_NAME]: { type: "stdio", command: process.execPath, args: [server], env },
      },
    },
    null,
    2,
  );
}

export const ENGINES: Readonly<Record<string, EngineSpec>> = {
  claude: {
    id: "claude",
    command: "claude",
    // Flags checked against `claude --help`, Claude Code 2.1.335.
    verified: true,
    args: ({ prompt, mcpConfigPath, maxTurns, model }) => [
      "-p",
      prompt,
      "--output-format",
      "stream-json",
      "--verbose",
      "--mcp-config",
      mcpConfigPath,
      "--strict-mcp-config",
      // No built-in tools (Bash, Read, Edit …): only the spike's MCP tools.
      "--tools",
      "",
      "--allowedTools",
      TOOL_NAMES.map((name) => `mcp__${SERVER_NAME}__${name}`).join(","),
      "--no-session-persistence",
      "--max-turns",
      String(maxTurns),
      ...(model ? ["--model", model] : []),
    ],
  },
  antigravity: {
    id: "antigravity",
    command: "agy",
    // Not installed here, so not checked. Its MCP servers are registered in
    // Antigravity's own settings, not on the command line: see README.
    verified: false,
    args: ({ prompt, model }) => ["-p", prompt, ...(model ? ["--model", model] : [])],
  },
  fake: {
    id: "fake",
    command: process.execPath,
    verified: true,
    args: ({ prompt, mcpConfigPath }) => [
      fileURLToPath(new URL("./fake-engine.ts", import.meta.url)),
      mcpConfigPath,
      prompt,
    ],
  },
};

/** What the engine reported about one run: Claude's final `result` line. */
export interface EngineReport {
  model?: string;
  mcpStatus?: string;
  isError?: boolean;
  numTurns?: number;
  durationMs?: number;
  durationApiMs?: number;
  costUsd?: number;
  inputTokens?: number;
  outputTokens?: number;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
  finalText?: string;
}

function num(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

/** Read Claude's stream-json output (also what the fake engine prints). */
export function parseStreamJson(lines: readonly string[]): EngineReport {
  const report: EngineReport = {};
  for (const line of lines) {
    let message: Record<string, unknown>;
    try {
      message = JSON.parse(line) as Record<string, unknown>;
    } catch {
      continue;
    }
    if (message.type === "system" && message.subtype === "init") {
      if (typeof message.model === "string") report.model = message.model;
      const servers = Array.isArray(message.mcp_servers) ? message.mcp_servers : [];
      const ours = servers.find(
        (s): s is Record<string, unknown> =>
          typeof s === "object" &&
          s !== null &&
          (s as Record<string, unknown>).name === SERVER_NAME,
      );
      if (ours && typeof ours.status === "string") report.mcpStatus = ours.status;
    }
    if (message.type === "result") {
      const usage = (
        typeof message.usage === "object" && message.usage !== null ? message.usage : {}
      ) as Record<string, unknown>;
      const set = <K extends keyof EngineReport>(key: K, value: EngineReport[K] | undefined) => {
        if (value !== undefined) report[key] = value;
      };
      set("isError", typeof message.is_error === "boolean" ? message.is_error : undefined);
      set("numTurns", num(message.num_turns));
      set("durationMs", num(message.duration_ms));
      set("durationApiMs", num(message.duration_api_ms));
      set("costUsd", num(message.total_cost_usd));
      set("inputTokens", num(usage.input_tokens));
      set("outputTokens", num(usage.output_tokens));
      set("cacheReadTokens", num(usage.cache_read_input_tokens));
      set("cacheWriteTokens", num(usage.cache_creation_input_tokens));
      set("finalText", typeof message.result === "string" ? message.result : undefined);
    }
  }
  return report;
}
