import assert from "node:assert/strict";
import { test } from "node:test";
import { FakeDesktop } from "./desktop.ts";
import { createTools, normaliseChord, type ToolLogEntry } from "./tools.ts";

function setup() {
  const desktop = new FakeDesktop();
  const log: ToolLogEntry[] = [];
  let clock = 1000;
  const tools = createTools(
    desktop,
    (entry) => log.push(entry),
    () => clock++,
  );
  const call = async (name: string, args: Record<string, unknown>) => {
    const tool = tools.find((t) => t.name === name);
    assert.ok(tool, `no tool ${name}`);
    return tool.call(args);
  };
  return { desktop, log, call };
}

test("offers exactly the four spike tools", () => {
  const names = createTools(new FakeDesktop(), () => undefined).map((t) => t.name);
  assert.deepEqual(names, ["screenshot", "click", "type_text", "press_key"]);
});

test("screenshot returns an image and the window size", async () => {
  const { call } = setup();
  const result = await call("screenshot", {});
  assert.equal(result.content[0]?.type, "image");
  assert.deepEqual(result.content[1], { type: "text", text: "Notepad window, 1x1 px." });
});

test("click accepts grid corners and refuses points off the grid", async () => {
  const { desktop, call } = setup();
  assert.equal((await call("click", { x: 0, y: 1000 })).isError, undefined);
  for (const bad of [{ x: -1, y: 0 }, { x: 0, y: 1001 }, { x: 1.5, y: 2 }, { x: "1", y: 2 }, {}]) {
    assert.equal((await call("click", bad)).isError, true, JSON.stringify(bad));
  }
  assert.deepEqual(desktop.actions, ["click 0,1000"]);
});

test("type_text allows line breaks and tabs but no other control characters", async () => {
  const { desktop, call } = setup();
  assert.equal((await call("type_text", { text: "one\ntwo\r\nthree\tfour" })).isError, undefined);
  for (const bad of ["", "a\u0007b", "a\u001bb", "a\u2028b", "x".repeat(501), 42]) {
    assert.equal((await call("type_text", { text: bad })).isError, true, JSON.stringify(bad));
  }
  assert.equal(desktop.actions.length, 1);
});

test("press_key allows the safe list only, after normalising", async () => {
  const { desktop, call } = setup();
  assert.equal((await call("press_key", { keys: " Ctrl + A " })).isError, undefined);
  assert.equal((await call("press_key", { keys: "ENTER" })).isError, undefined);
  for (const bad of ["alt+f4", "ctrl+s", "win+r", "ctrl+w", "ctrl+alt+delete", "a", ""]) {
    assert.equal((await call("press_key", { keys: bad })).isError, true, bad);
  }
  assert.deepEqual(desktop.actions, ["key ctrl+a", "key enter"]);
  assert.equal(normaliseChord("Ctrl++Home"), "ctrl+home");
});

test("every call is timed and logged, including refusals", async () => {
  const { log, call } = setup();
  await call("click", { x: 1, y: 2 });
  await call("press_key", { keys: "alt+f4" });
  assert.deepEqual(log, [
    { tool: "click", startedAt: 1000, endedAt: 1001, ok: true },
    {
      tool: "press_key",
      startedAt: 1002,
      endedAt: 1003,
      ok: false,
      error:
        "key not allowed in this spike: alt+f4. Allowed: enter, tab, escape, backspace, delete, up, down, left, right, home, end, ctrl+a, ctrl+z, ctrl+home, ctrl+end",
    },
  ]);
});
