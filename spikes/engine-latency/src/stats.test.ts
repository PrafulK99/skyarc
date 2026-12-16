import assert from "node:assert/strict";
import { test } from "node:test";
import { analyse, percentile, toMarkdown } from "./stats.ts";

test("percentile interpolates and handles empty input", () => {
  assert.equal(percentile([], 50), null);
  assert.equal(percentile([5], 90), 5);
  assert.equal(percentile([4, 1, 3, 2], 50), 2.5);
  assert.equal(percentile([1, 2, 3, 4, 5], 90), 4.6);
});

test("analyse splits start-up, think, exec and tail time", () => {
  const stats = analyse({
    engine: "claude",
    task: "type",
    attempt: 1,
    spawnedAt: 0,
    exitedAt: 20_000,
    exitCode: 0,
    timedOut: false,
    minSteps: 3,
    report: { numTurns: 4 },
    // Deliberately out of order: analyse sorts by start time.
    tools: [
      { tool: "type_text", startedAt: 12_000, endedAt: 12_500, ok: true },
      { tool: "screenshot", startedAt: 6_000, endedAt: 6_200, ok: true },
      { tool: "click", startedAt: 9_200, endedAt: 9_300, ok: false, error: "refused" },
    ],
  });
  assert.equal(stats.ok, true);
  assert.equal(stats.totalMs, 20_000);
  assert.equal(stats.startupMs, 6_000);
  assert.deepEqual(stats.execMs, [200, 100, 500]);
  assert.deepEqual(stats.thinkMs, [3_000, 2_700]);
  assert.deepEqual(stats.stepMs, [3_100, 3_200]);
  assert.equal(stats.tailMs, 7_500);
  assert.equal(stats.toolCalls, 3);
  assert.equal(stats.failedToolCalls, 1);
});

test("a run with no tool calls, a timeout or an engine error is not ok", () => {
  const base = {
    engine: "claude",
    task: "type",
    attempt: 1,
    spawnedAt: 0,
    exitedAt: 1_000,
    exitCode: 0,
    timedOut: false,
    minSteps: 4,
    tools: [],
    report: {},
  };
  const empty = analyse(base);
  assert.equal(empty.startupMs, null);
  assert.equal(empty.tailMs, null);
  assert.equal(analyse({ ...base, timedOut: true }).ok, false);
  assert.equal(analyse({ ...base, exitCode: 1 }).ok, false);
  assert.equal(analyse({ ...base, report: { isError: true } }).ok, false);
  assert.equal(analyse({ ...base, verified: false }).ok, false);
  assert.equal(analyse({ ...base, verified: true }).verified, true);
  assert.equal(empty.verified, null);
});

test("markdown gives one row per run and a G0 verdict per engine", () => {
  const make = (engine: string, steps: [number, number][]) =>
    analyse({
      engine,
      task: "type",
      attempt: 1,
      spawnedAt: 0,
      exitedAt: 100_000,
      exitCode: 0,
      timedOut: false,
      minSteps: 4,
      report: { inputTokens: 1200, outputTokens: 80, costUsd: 0.01234 },
      tools: steps.map(([startedAt, endedAt]) => ({ tool: "click", startedAt, endedAt, ok: true })),
    });
  const markdown = toMarkdown([
    make("fast", [
      [1_000, 1_100],
      [3_100, 3_200],
    ]),
    make("slow", [
      [1_000, 1_100],
      [9_100, 9_200],
    ]),
  ]);
  assert.match(
    markdown,
    /\| fast \| type \| 1 \| yes \| – \| 100\.0 \| 1\.0 \| 2\.1 \| 2\.1 \| 2\.0 \| 2 \(min 4\) \| 0 \| – \| 1200 \| 80 \| – \| 0\.0123 \|/,
  );
  assert.match(
    markdown,
    /\*\*fast\*\*: 1 steps, p50 2\.1 s, p90 2\.1 s → G0 \(5 s per simple step\) \*\*pass\*\*/,
  );
  assert.match(
    markdown,
    /\*\*slow\*\*: 1 steps, p50 8\.1 s, p90 8\.1 s → G0 \(5 s per simple step\) \*\*fail\*\*/,
  );
});
