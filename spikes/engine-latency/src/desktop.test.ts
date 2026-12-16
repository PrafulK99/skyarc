import assert from "node:assert/strict";
import { test } from "node:test";
import { WindowsDesktop } from "./desktop.ts";

// Read-only: compiles the worker's C# helper and asks whether exactly one
// Notepad window is open. It never captures, clicks or types.
test("the Windows worker starts and answers a read-only probe", {
  skip: process.platform !== "win32",
  timeout: 60_000,
}, async () => {
  const desktop = await WindowsDesktop.start();
  try {
    const probe = await desktop.probe();
    assert.equal(typeof probe.notepad, "boolean");
    if (!probe.notepad) assert.match(probe.reason ?? "", /Notepad/);
  } finally {
    desktop.close();
  }
});
