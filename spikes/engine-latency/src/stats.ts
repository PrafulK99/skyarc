// Turn one run's timestamps into per-step latencies and a markdown table.

import type { EngineReport } from "./engines.ts";
import type { ToolLogEntry } from "./tools.ts";

/** Gate G0 from the build plan: a simple step must take under 5 seconds. */
export const G0_STEP_LIMIT_MS = 5_000;

export interface RunTiming {
  engine: string;
  task: string;
  attempt: number;
  spawnedAt: number;
  exitedAt: number;
  exitCode: number | null;
  timedOut: boolean;
  tools: readonly ToolLogEntry[];
  report: EngineReport;
  minSteps: number;
  /** Notepad's text matched the task afterwards. Undefined when not checked (dry run). */
  verified?: boolean;
}

export interface RunStats {
  engine: string;
  task: string;
  attempt: number;
  ok: boolean;
  totalMs: number;
  /** Spawn to first tool call: CLI start-up plus the first model turn. */
  startupMs: number | null;
  /** Gaps between one tool call ending and the next starting: model thinking time. */
  thinkMs: number[];
  /** Time inside each tool call. */
  execMs: number[];
  /** think + exec for every step after the first. */
  stepMs: number[];
  /** Last tool call to process exit: the final answer. */
  tailMs: number | null;
  toolCalls: number;
  failedToolCalls: number;
  minSteps: number;
  report: EngineReport;
  verified: boolean | null;
}

export function percentile(values: readonly number[], p: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = (p / 100) * (sorted.length - 1);
  const low = Math.floor(rank);
  const high = Math.ceil(rank);
  const lowValue = sorted[low] ?? 0;
  const highValue = sorted[high] ?? lowValue;
  return lowValue + (highValue - lowValue) * (rank - low);
}

export function analyse(run: RunTiming): RunStats {
  const tools = [...run.tools].sort((a, b) => a.startedAt - b.startedAt);
  const thinkMs: number[] = [];
  const execMs: number[] = [];
  const stepMs: number[] = [];
  tools.forEach((entry, index) => {
    const exec = entry.endedAt - entry.startedAt;
    execMs.push(exec);
    const previous = tools[index - 1];
    if (previous) {
      const think = Math.max(0, entry.startedAt - previous.endedAt);
      thinkMs.push(think);
      stepMs.push(think + exec);
    }
  });
  const first = tools[0];
  const last = tools.at(-1);
  return {
    engine: run.engine,
    task: run.task,
    attempt: run.attempt,
    ok:
      !run.timedOut && run.exitCode === 0 && run.report.isError !== true && run.verified !== false,
    totalMs: run.exitedAt - run.spawnedAt,
    startupMs: first ? first.startedAt - run.spawnedAt : null,
    thinkMs,
    execMs,
    stepMs,
    tailMs: last ? run.exitedAt - last.endedAt : null,
    toolCalls: tools.length,
    failedToolCalls: tools.filter((t) => !t.ok).length,
    minSteps: run.minSteps,
    verified: run.verified ?? null,
    report: run.report,
  };
}

const seconds = (ms: number | null | undefined): string =>
  ms == null ? "–" : (ms / 1000).toFixed(1);
const integer = (n: number | undefined): string => (n === undefined ? "–" : String(n));

/** Markdown summary: one row per run, then the G0 verdict per engine. */
export function toMarkdown(all: readonly RunStats[]): string {
  const rows = all.map((s) =>
    [
      s.engine,
      s.task,
      String(s.attempt),
      s.ok ? "yes" : "no",
      s.verified === null ? "–" : s.verified ? "yes" : "no",
      seconds(s.totalMs),
      seconds(s.startupMs),
      seconds(percentile(s.stepMs, 50)),
      seconds(percentile(s.stepMs, 90)),
      seconds(percentile(s.thinkMs, 50)),
      `${s.toolCalls} (min ${s.minSteps})`,
      String(s.failedToolCalls),
      integer(s.report.numTurns),
      integer(s.report.inputTokens),
      integer(s.report.outputTokens),
      integer(s.report.cacheReadTokens),
      s.report.costUsd === undefined ? "–" : s.report.costUsd.toFixed(4),
    ].join(" | "),
  );
  const header =
    "| Engine | Task | Run | OK | Text OK | Total s | Start-up s | Step p50 s | Step p90 s | Think p50 s | Tool calls | Failed | Turns | In tok | Out tok | Cache-read tok | API-equiv. USD |\n" +
    "|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|";
  const engines = [...new Set(all.map((s) => s.engine))];
  const verdicts = engines.map((engine) => {
    const steps = all.filter((s) => s.engine === engine).flatMap((s) => s.stepMs);
    const p50 = percentile(steps, 50);
    const p90 = percentile(steps, 90);
    const pass = p50 !== null && p50 < G0_STEP_LIMIT_MS;
    return `- **${engine}**: ${steps.length} steps, p50 ${seconds(p50)} s, p90 ${seconds(p90)} s → G0 (${G0_STEP_LIMIT_MS / 1000} s per simple step) **${p50 === null ? "no data" : pass ? "pass" : "fail"}**`;
  });
  return `${header}\n${rows.map((r) => `| ${r} |`).join("\n")}\n\n${verdicts.join("\n")}\n`;
}
