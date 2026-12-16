import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { ENGINES, mcpConfig, parseStreamJson, TASKS } from "./engines.ts";
import type { ToolLogEntry } from "./tools.ts";

test("claude runs with only the spike's MCP tools and no built-in tools", () => {
  const claude = ENGINES.claude;
  assert.ok(claude);
  const args = claude.args({
    prompt: "do it",
    mcpConfigPath: "C:\\cfg.json",
    maxTurns: 9,
    model: "sonnet",
  });
  assert.equal(args[0], "-p");
  assert.equal(args[1], "do it");
  const after = (flag: string) => args[args.indexOf(flag) + 1];
  assert.equal(after("--output-format"), "stream-json");
  assert.equal(after("--mcp-config"), "C:\\cfg.json");
  assert.ok(args.includes("--strict-mcp-config"));
  assert.equal(after("--tools"), "");
  assert.equal(
    after("--allowedTools"),
    "mcp__spike__screenshot,mcp__spike__click,mcp__spike__type_text,mcp__spike__press_key",
  );
  assert.ok(args.includes("--no-session-persistence"));
  assert.equal(after("--max-turns"), "9");
  assert.equal(after("--model"), "sonnet");
  assert.ok(!args.some((a) => a.includes("dangerously")), "never skips permissions");
});

test("antigravity stays marked unverified until checked against the real CLI", () => {
  assert.equal(ENGINES.antigravity?.verified, false);
});

test("three tasks with distinct ids that all forbid saving", () => {
  assert.deepEqual(
    TASKS.map((t) => t.id),
    ["type", "lines", "menu"],
  );
  for (const task of TASKS) assert.match(task.prompt, /Do not save the file/);
});

test("mcpConfig launches the spike server with node and the given environment", () => {
  const config = JSON.parse(mcpConfig({ SPIKE_DESKTOP: "fake" })) as {
    mcpServers: { spike: { command: string; args: string[]; env: Record<string, string> } };
  };
  assert.equal(config.mcpServers.spike.command, process.execPath);
  assert.match(config.mcpServers.spike.args[0] ?? "", /server\.ts$/);
  assert.deepEqual(config.mcpServers.spike.env, { SPIKE_DESKTOP: "fake" });
});

test("parseStreamJson reads Claude's init and result lines and skips noise", () => {
  const report = parseStreamJson([
    "not json",
    JSON.stringify({
      type: "system",
      subtype: "init",
      model: "claude-x",
      mcp_servers: [{ name: "spike", status: "connected" }],
    }),
    JSON.stringify({ type: "assistant", message: {} }),
    JSON.stringify({
      type: "result",
      subtype: "success",
      is_error: false,
      num_turns: 5,
      duration_ms: 21000,
      duration_api_ms: 15000,
      total_cost_usd: 0.05,
      usage: {
        input_tokens: 10,
        output_tokens: 300,
        cache_read_input_tokens: 9000,
        cache_creation_input_tokens: 4000,
      },
      result: "Typed it.",
    }),
  ]);
  assert.deepEqual(report, {
    model: "claude-x",
    mcpStatus: "connected",
    isError: false,
    numTurns: 5,
    durationMs: 21000,
    durationApiMs: 15000,
    costUsd: 0.05,
    inputTokens: 10,
    outputTokens: 300,
    cacheReadTokens: 9000,
    cacheWriteTokens: 4000,
    finalText: "Typed it.",
  });
});

test("end to end: the fake engine drives the real server over stdio with the fake desktop", async () => {
  const work = mkdtempSync(join(tmpdir(), "skyarc-spike-test-"));
  try {
    const log = join(work, "tools.jsonl");
    const configPath = join(work, "mcp.json");
    writeFileSync(configPath, mcpConfig({ SPIKE_LOG: log, SPIKE_DESKTOP: "fake" }));
    const fake = ENGINES.fake;
    const task = TASKS.find((t) => t.id === "lines");
    assert.ok(fake && task);
    const child = spawn(
      fake.command,
      fake.args({ prompt: task.prompt, mcpConfigPath: configPath, maxTurns: 5 }),
      {
        env: { ...process.env, FAKE_THINK_MS: "5" },
      },
    );
    let stdout = "";
    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString("utf8");
    });
    const code = await new Promise<number | null>((resolve) => child.on("exit", resolve));
    assert.equal(code, 0);

    const report = parseStreamJson(stdout.split("\n"));
    assert.equal(report.mcpStatus, "connected");
    assert.equal(report.isError, false);
    const entries = readFileSync(log, "utf8")
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line) as ToolLogEntry);
    assert.deepEqual(
      entries.map((e) => [e.tool, e.ok]),
      [
        ["screenshot", true],
        ["click", true],
        ["press_key", true],
        ["type_text", true],
        ["screenshot", true],
      ],
    );
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});
