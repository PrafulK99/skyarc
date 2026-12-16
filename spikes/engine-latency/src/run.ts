// P0.8 harness: run engines on the Notepad tasks and time every step.
//
//   node src/run.ts --engine claude [--task type|lines|menu|all] [--repeat 3]
//                   [--model NAME] [--max-turns 15] [--timeout 180]
//                   [--notepad-title skyarc-spike] [--dry-run] [--yes] [--allow-unverified]
//
// --dry-run uses the fake desktop: nothing on screen is touched. Without it the
// engine clicks and types in your one open Notepad window, whose active tab
// must be the spike file, so the harness asks first (or needs --yes). Before
// each run the harness clears that tab; afterwards it reads the text back to
// check the task was done. Results go to results/<timestamp>/ (git-ignored).

import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { WindowsDesktop } from "./desktop.ts";
import { ENGINES, mcpConfig, normaliseText, parseStreamJson, TASKS } from "./engines.ts";
import { analyse, type RunStats, type RunTiming, toMarkdown } from "./stats.ts";
import type { ToolLogEntry } from "./tools.ts";

const RESULTS = fileURLToPath(new URL("../results/", import.meta.url));

function killTree(pid: number | undefined): void {
  if (pid === undefined) return;
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/pid", String(pid), "/T", "/F"], { stdio: "ignore" });
  } else {
    process.kill(pid, "SIGKILL");
  }
}

function readToolLog(path: string): ToolLogEntry[] {
  try {
    return readFileSync(path, "utf8")
      .split("\n")
      .filter((line) => line.trim().length > 0)
      .map((line) => JSON.parse(line) as ToolLogEntry);
  } catch {
    return [];
  }
}

/** Find Notepad (read-only), warn, ask. Returns the open desktop, or null to stop. */
async function openRealDesktop(yes: boolean): Promise<WindowsDesktop | null> {
  const desktop = await WindowsDesktop.start();
  const probe = await desktop.probe();
  if (!probe.notepad) {
    console.error(`Cannot start: ${probe.reason ?? "no Notepad window"}`);
    desktop.close();
    return null;
  }
  console.log(
    [
      "",
      "This run clicks and types in your open Notepad window and sends screenshots of it to the",
      "engine. Screenshots start at Notepad's menu bar, so tab names are not shown, and every action",
      `is refused unless the active tab is the spike file (${process.env.SPIKE_NOTEPAD_TITLE}).`,
      "The harness clears that tab before each run. It uses your plan's usage.",
      "To stop: click any other window (typing and keys are refused when Notepad is not in front),",
      "or press Ctrl+C here.",
      "",
    ].join("\n"),
  );
  let go = yes;
  if (!go && process.stdin.isTTY) {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    const answer = await new Promise<string>((resolve) =>
      rl.question("Type yes to continue: ", resolve),
    );
    rl.close();
    go = answer.trim().toLowerCase() === "yes";
  } else if (!go) {
    console.error("Not a terminal: pass --yes to confirm.");
  }
  if (!go) {
    desktop.close();
    return null;
  }
  return desktop;
}

/** Bring Notepad forward and empty the spike tab, so every run starts the same. */
async function clearSpikeTab(desktop: WindowsDesktop): Promise<void> {
  await desktop.focus();
  await desktop.click(500, 500);
  await desktop.pressKeys("ctrl+a");
  await desktop.pressKeys("delete");
  if (normaliseText(await desktop.readText()) !== "") {
    throw new Error("could not clear the spike tab before the run");
  }
}

async function runOnce(options: {
  engineId: string;
  taskId: string;
  attempt: number;
  dryRun: boolean;
  maxTurns: number;
  timeoutMs: number;
  model: string | undefined;
  outDir: string;
  desktop: WindowsDesktop | null;
}): Promise<RunTiming> {
  const engine = ENGINES[options.engineId];
  const task = TASKS.find((t) => t.id === options.taskId);
  if (!engine || !task) throw new Error("unknown engine or task");

  // A fresh, empty working folder: no project CLAUDE.md or settings shape the run.
  const work = mkdtempSync(join(tmpdir(), "skyarc-spike-"));
  const stem = `${engine.id}-${task.id}-${options.attempt}`;
  const toolLog = join(options.outDir, `${stem}.tools.jsonl`);
  const configPath = join(work, "mcp.json");
  writeFileSync(
    configPath,
    mcpConfig({
      SPIKE_LOG: toolLog,
      SPIKE_DESKTOP: options.dryRun ? "fake" : "windows",
      SPIKE_FAKE_DELAY_MS: "20",
      SPIKE_NOTEPAD_TITLE: process.env.SPIKE_NOTEPAD_TITLE ?? "",
    }),
  );

  const args = engine.args({
    prompt: task.prompt,
    mcpConfigPath: configPath,
    maxTurns: options.maxTurns,
    ...(options.model ? { model: options.model } : {}),
  });
  if (options.desktop) await clearSpikeTab(options.desktop);
  const lines: string[] = [];
  const spawnedAt = Date.now();
  const child = spawn(engine.command, args, {
    cwd: work,
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });
  createInterface({ input: child.stdout }).on("line", (line) => lines.push(line));
  const stderr: string[] = [];
  child.stderr.on("data", (chunk: Buffer) => stderr.push(chunk.toString("utf8")));

  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    killTree(child.pid);
  }, options.timeoutMs);
  const exitCode = await new Promise<number | null>((resolve) => {
    child.on("error", (cause) => {
      stderr.push(String(cause));
      resolve(null);
    });
    child.on("exit", (code) => resolve(code));
  });
  const exitedAt = Date.now();
  clearTimeout(timer);

  writeFileSync(join(options.outDir, `${stem}.stream.jsonl`), `${lines.join("\n")}\n`);
  if (stderr.length > 0) writeFileSync(join(options.outDir, `${stem}.stderr.txt`), stderr.join(""));
  rmSync(work, { recursive: true, force: true });

  let verified: boolean | undefined;
  if (options.desktop) {
    const text = await options.desktop.readText();
    writeFileSync(join(options.outDir, `${stem}.text.txt`), text);
    verified = normaliseText(text) === task.expected;
  }

  return {
    engine: engine.id,
    task: task.id,
    attempt: options.attempt,
    spawnedAt,
    exitedAt,
    exitCode,
    timedOut,
    tools: readToolLog(toolLog),
    report: parseStreamJson(lines),
    minSteps: task.minSteps,
    ...(verified === undefined ? {} : { verified }),
  };
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      engine: { type: "string", default: "claude" },
      task: { type: "string", default: "all" },
      repeat: { type: "string", default: "1" },
      model: { type: "string" },
      "max-turns": { type: "string", default: "15" },
      timeout: { type: "string", default: "180" },
      "dry-run": { type: "boolean", default: false },
      yes: { type: "boolean", default: false },
      "allow-unverified": { type: "boolean", default: false },
      "notepad-title": { type: "string", default: "skyarc-spike" },
    },
  });
  const engine = ENGINES[values.engine];
  if (!engine)
    throw new Error(
      `unknown engine "${values.engine}". Choose: ${Object.keys(ENGINES).join(", ")}`,
    );
  if (!engine.verified && !values["allow-unverified"]) {
    throw new Error(
      `the ${engine.id} command line is not verified yet (see README); pass --allow-unverified to try it`,
    );
  }
  const tasks = values.task === "all" ? TASKS.map((t) => t.id) : [values.task];
  for (const id of tasks) {
    if (!TASKS.some((t) => t.id === id)) throw new Error(`unknown task "${id}"`);
  }
  const repeat = Number.parseInt(values.repeat, 10);
  const maxTurns = Number.parseInt(values["max-turns"], 10);
  const timeoutMs = Number.parseInt(values.timeout, 10) * 1000;
  if (![repeat, maxTurns, timeoutMs].every((n) => Number.isInteger(n) && n > 0)) {
    throw new Error("--repeat, --max-turns and --timeout must be positive integers");
  }

  const dryRun = values["dry-run"];
  // Read by every desktop worker, the harness's and the server's: actions are
  // refused unless Notepad's active tab has this in its title.
  process.env.SPIKE_NOTEPAD_TITLE = values["notepad-title"];
  const desktop = dryRun ? null : await openRealDesktop(values.yes);
  if (!dryRun && desktop === null) {
    process.exitCode = 1;
    return;
  }

  const outDir = join(RESULTS, new Date().toISOString().replace(/[:.]/g, "-"));
  mkdirSync(outDir, { recursive: true });
  const stats: RunStats[] = [];
  let aborted: string | null = null;
  runs: for (const taskId of tasks) {
    for (let attempt = 1; attempt <= repeat; attempt++) {
      console.log(`${engine.id} / ${taskId} / run ${attempt} …`);
      let timing: RunTiming;
      try {
        timing = await runOnce({
          engineId: engine.id,
          taskId,
          attempt,
          dryRun,
          maxTurns,
          timeoutMs,
          model: values.model,
          outDir,
          desktop,
        });
      } catch (cause) {
        // Usually the Notepad window changed (closed, minimised, another tab):
        // stop, but keep the runs already done.
        aborted = `${taskId} run ${attempt}: ${cause instanceof Error ? cause.message : String(cause)}`;
        console.error(`  stopped: ${aborted}`);
        break runs;
      }
      const result = analyse(timing);
      stats.push(result);
      // Saved after every run, so an aborted session keeps what it measured.
      writeFileSync(join(outDir, "stats.json"), `${JSON.stringify(stats, null, 2)}\n`);
      writeFileSync(join(outDir, "summary.md"), toMarkdown(stats));
      const status = result.ok
        ? "ok"
        : timing.timedOut
          ? "timed out"
          : timing.verified === false
            ? "wrong text in Notepad"
            : `failed (exit ${String(timing.exitCode)})`;
      console.log(
        `  ${status}: ${(result.totalMs / 1000).toFixed(1)} s, ${result.toolCalls} tool calls`,
      );
    }
  }
  desktop?.close();
  const markdown = `${toMarkdown(stats)}${aborted ? `\nStopped early at ${aborted}\n` : ""}`;
  writeFileSync(join(outDir, "summary.md"), markdown);
  writeFileSync(join(outDir, "stats.json"), `${JSON.stringify(stats, null, 2)}\n`);
  console.log(`\n${markdown}\nSaved to ${outDir}`);
  if (aborted) process.exitCode = 1;
}

main().catch((cause: unknown) => {
  console.error(cause instanceof Error ? cause.message : String(cause));
  process.exitCode = 1;
});
