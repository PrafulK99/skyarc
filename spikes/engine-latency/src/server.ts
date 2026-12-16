// Entry point the engine launches: `node src/server.ts`.
//
// Environment:
//   SPIKE_DESKTOP  "windows" (default) or "fake"
//   SPIKE_LOG      file to append one JSON line per tool call (timings)

import { appendFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { FakeDesktop, WindowsDesktop } from "./desktop.ts";
import { handleLine } from "./mcp.ts";
import { createTools, type Desktop, type ToolLogEntry } from "./tools.ts";

async function main(): Promise<void> {
  const logPath = process.env.SPIKE_LOG;
  const log = (entry: ToolLogEntry): void => {
    if (logPath) appendFileSync(logPath, `${JSON.stringify(entry)}\n`);
  };

  // Start the backend in parallel: answering `initialize` must not wait for
  // PowerShell to compile its helper, or engine start-up would look slower.
  const fake = process.env.SPIKE_DESKTOP === "fake";
  const ready: Promise<Desktop & { close?: () => void }> = fake
    ? Promise.resolve(new FakeDesktop(Number(process.env.SPIKE_FAKE_DELAY_MS ?? "0")))
    : WindowsDesktop.start();
  ready.catch(() => undefined); // Reported on the first tool call instead.
  const desktop: Desktop = {
    screenshot: async () => (await ready).screenshot(),
    click: async (x, y) => (await ready).click(x, y),
    typeText: async (text) => (await ready).typeText(text),
    pressKeys: async (chord) => (await ready).pressKeys(chord),
  };
  const tools = createTools(desktop, log);

  const lines = createInterface({ input: process.stdin });
  lines.on("line", (line) => {
    if (line.trim().length === 0) return;
    void handleLine(line, tools).then((reply) => {
      if (reply !== undefined) process.stdout.write(`${reply}\n`);
    });
  });
  lines.on("close", () => {
    void ready.then((backend) => backend.close?.()).catch(() => undefined);
  });
}

main().catch((cause: unknown) => {
  process.stderr.write(
    `spike server failed: ${cause instanceof Error ? cause.message : String(cause)}\n`,
  );
  process.exitCode = 1;
});
