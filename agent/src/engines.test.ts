import assert from "node:assert/strict";
import { test } from "node:test";
import { ENGINES, findEngine } from "./engines.ts";

test("engine ids are unique", () => {
  const ids = ENGINES.map((engine) => engine.id);
  assert.equal(new Set(ids).size, ids.length);
});

test("every plan engine names the command it starts", () => {
  for (const engine of ENGINES.filter((e) => e.kind === "plan")) {
    assert.ok(engine.command, `${engine.id} has no command`);
  }
});

test("findEngine returns undefined for an unknown id", () => {
  assert.equal(findEngine("nope"), undefined);
  assert.equal(findEngine("claude-plan")?.command, "claude");
});
