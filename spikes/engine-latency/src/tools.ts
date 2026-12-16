// The spike's desktop tools: screenshot, click, type_text, press_key.
//
// Every action is confined to one Notepad window. Coordinates use the same
// 0..=1000 grid as `crates/protocol`, relative to that window, so the model
// never sees or touches anything outside it. The real checks (is the target
// Notepad, is Notepad in front) live in the desktop backend; this file
// validates arguments and records timings.

import type { Tool, ToolResult } from "./mcp.ts";

export const GRID_MAX = 1000;
export const MAX_TEXT_LENGTH = 500;

/** Keys and chords the spike may press. Anything else is refused. */
export const ALLOWED_KEYS: ReadonlySet<string> = new Set([
  "enter",
  "tab",
  "escape",
  "backspace",
  "delete",
  "up",
  "down",
  "left",
  "right",
  "home",
  "end",
  "ctrl+a",
  "ctrl+z",
  "ctrl+home",
  "ctrl+end",
]);

/** A screenshot of the Notepad window, base64 PNG. */
export interface WindowShot {
  png: string;
  width: number;
  height: number;
}

/** The OS-facing side. The Windows backend and the fake both implement it. */
export interface Desktop {
  screenshot(): Promise<WindowShot>;
  click(x: number, y: number): Promise<void>;
  typeText(text: string): Promise<void>;
  pressKeys(chord: string): Promise<void>;
}

/** One line of the timing log the harness reads afterwards. */
export interface ToolLogEntry {
  tool: string;
  startedAt: number;
  endedAt: number;
  ok: boolean;
  error?: string;
}

export type ToolLog = (entry: ToolLogEntry) => void;

export function normaliseChord(chord: string): string {
  return chord
    .toLowerCase()
    .split("+")
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
    .join("+");
}

function gridValue(args: Record<string, unknown>, key: "x" | "y"): number {
  const value = args[key];
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > GRID_MAX) {
    throw new Error(`${key} must be an integer from 0 to ${GRID_MAX}`);
  }
  return value;
}

function textValue(args: Record<string, unknown>): string {
  const text = args.text;
  if (typeof text !== "string" || text.length === 0) {
    throw new Error("text must be a non-empty string");
  }
  if (text.length > MAX_TEXT_LENGTH) {
    throw new Error(`text is limited to ${MAX_TEXT_LENGTH} characters`);
  }
  if ([...text].some(isForbiddenCharacter)) {
    throw new Error("text may not contain control characters other than line breaks and tabs");
  }
  return text;
}

/** Line breaks (CR, LF) and tabs are fine in Notepad; other control characters are not. */
function isForbiddenCharacter(character: string): boolean {
  const code = character.codePointAt(0) ?? 0;
  if (code === 0x09 || code === 0x0a || code === 0x0d) return false;
  return code < 0x20 || code === 0x7f || code === 0x2028 || code === 0x2029;
}

function chordValue(args: Record<string, unknown>): string {
  const keys = args.keys;
  if (typeof keys !== "string") {
    throw new Error('keys must be a string such as "enter" or "ctrl+a"');
  }
  const chord = normaliseChord(keys);
  if (!ALLOWED_KEYS.has(chord)) {
    throw new Error(
      `key not allowed in this spike: ${chord}. Allowed: ${[...ALLOWED_KEYS].join(", ")}`,
    );
  }
  return chord;
}

const ok = (text: string): ToolResult => ({ content: [{ type: "text", text }] });

/** Wrap a handler so every call is timed and logged, success or failure. */
function timed(
  name: string,
  log: ToolLog,
  now: () => number,
  run: (args: Record<string, unknown>) => Promise<ToolResult>,
): (args: Record<string, unknown>) => Promise<ToolResult> {
  return async (args) => {
    const startedAt = now();
    try {
      const result = await run(args);
      log({ tool: name, startedAt, endedAt: now(), ok: true });
      return result;
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause);
      log({ tool: name, startedAt, endedAt: now(), ok: false, error: message });
      return { content: [{ type: "text", text: message }], isError: true };
    }
  };
}

const GRID_NOTE =
  "Coordinates are on a 0-1000 grid relative to the Notepad window screenshot: " +
  "(0,0) is its top-left corner, (1000,1000) its bottom-right.";

export function createTools(desktop: Desktop, log: ToolLog, now: () => number = Date.now): Tool[] {
  return [
    {
      name: "screenshot",
      description: `Capture the Notepad window (only that window). ${GRID_NOTE}`,
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      call: timed("screenshot", log, now, async () => {
        const shot = await desktop.screenshot();
        return {
          content: [
            { type: "image", data: shot.png, mimeType: "image/png" },
            { type: "text", text: `Notepad window, ${shot.width}x${shot.height} px.` },
          ],
        };
      }),
    },
    {
      name: "click",
      description: `Left-click a point in the Notepad window. ${GRID_NOTE}`,
      inputSchema: {
        type: "object",
        properties: {
          x: { type: "integer", minimum: 0, maximum: GRID_MAX },
          y: { type: "integer", minimum: 0, maximum: GRID_MAX },
        },
        required: ["x", "y"],
        additionalProperties: false,
      },
      call: timed("click", log, now, async (args) => {
        const x = gridValue(args, "x");
        const y = gridValue(args, "y");
        await desktop.click(x, y);
        return ok(`Clicked (${x}, ${y}).`);
      }),
    },
    {
      name: "type_text",
      description: `Type text into Notepad. Notepad must be the active window: click its text area first. Up to ${MAX_TEXT_LENGTH} characters.`,
      inputSchema: {
        type: "object",
        properties: { text: { type: "string", maxLength: MAX_TEXT_LENGTH } },
        required: ["text"],
        additionalProperties: false,
      },
      call: timed("type_text", log, now, async (args) => {
        const text = textValue(args);
        await desktop.typeText(text);
        return ok(`Typed ${text.length} characters.`);
      }),
    },
    {
      name: "press_key",
      description: `Press one key or chord in Notepad, for example "enter" or "ctrl+a". Allowed: ${[...ALLOWED_KEYS].join(", ")}.`,
      inputSchema: {
        type: "object",
        properties: { keys: { type: "string" } },
        required: ["keys"],
        additionalProperties: false,
      },
      call: timed("press_key", log, now, async (args) => {
        const chord = chordValue(args);
        await desktop.pressKeys(chord);
        return ok(`Pressed ${chord}.`);
      }),
    },
  ];
}
