// Desktop backends for the spike: the real Windows worker and a fake.

import { type ChildProcessWithoutNullStreams, spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import type { Desktop, WindowShot } from "./tools.ts";

const WORKER = fileURLToPath(new URL("./desktop-worker.ps1", import.meta.url));
const REPLY_TIMEOUT_MS = 15_000;

interface Reply {
  ok?: boolean;
  ready?: boolean;
  error?: string;
  png?: string;
  width?: number;
  height?: number;
  notepad?: boolean;
  text?: string;
  reason?: string | null;
}

/**
 * Talks to `desktop-worker.ps1`, one JSON line each way. Requests are
 * serialised: the worker handles one at a time.
 */
export class WindowsDesktop implements Desktop {
  readonly #child: ChildProcessWithoutNullStreams;
  readonly #replies: Reply[] = [];
  readonly #waiting: ((reply: Reply) => void)[] = [];
  #queue: Promise<unknown> = Promise.resolve();
  #closed = false;

  private constructor(child: ChildProcessWithoutNullStreams) {
    this.#child = child;
    const lines = createInterface({ input: child.stdout });
    lines.on("line", (line) => {
      let reply: Reply;
      try {
        reply = JSON.parse(line) as Reply;
      } catch {
        reply = { ok: false, error: `worker sent non-JSON: ${line.slice(0, 200)}` };
      }
      const waiter = this.#waiting.shift();
      if (waiter) waiter(reply);
      else this.#replies.push(reply);
    });
    child.on("exit", () => {
      this.#closed = true;
      for (const waiter of this.#waiting.splice(0))
        waiter({ ok: false, error: "desktop worker exited" });
    });
  }

  /** Start the worker and wait until its C# helper has compiled. */
  static async start(): Promise<WindowsDesktop> {
    if (process.platform !== "win32") throw new Error("the Windows desktop backend needs Windows");
    // Absolute path: the engine may start this server with a trimmed PATH.
    const powershell = `${process.env.SystemRoot ?? "C:\\Windows"}\\System32\\WindowsPowerShell\\v1.0\\powershell.exe`;
    const child = spawn(
      powershell,
      // Bypass applies to this one process, so it can run the spike's own script.
      ["-NoLogo", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", WORKER],
      { stdio: ["pipe", "pipe", "pipe"], windowsHide: true },
    );
    const desktop = new WindowsDesktop(child);
    const first = await desktop.#next();
    if (first.ready !== true) {
      desktop.close();
      throw new Error(`desktop worker failed to start: ${first.error ?? "no ready line"}`);
    }
    return desktop;
  }

  #next(): Promise<Reply> {
    const queued = this.#replies.shift();
    if (queued) return Promise.resolve(queued);
    if (this.#closed) return Promise.resolve({ ok: false, error: "desktop worker exited" });
    return new Promise((resolve) => {
      const timer = setTimeout(
        () => resolve({ ok: false, error: "desktop worker timed out" }),
        REPLY_TIMEOUT_MS,
      );
      this.#waiting.push((reply) => {
        clearTimeout(timer);
        resolve(reply);
      });
    });
  }

  #request(body: Record<string, unknown>): Promise<Reply> {
    const run = async () => {
      this.#child.stdin.write(`${JSON.stringify(body)}\n`);
      const reply = await this.#next();
      if (reply.ok !== true) throw new Error(reply.error ?? "desktop worker failed");
      return reply;
    };
    const result = this.#queue.then(run, run);
    this.#queue = result.catch(() => undefined);
    return result;
  }

  /** Read-only: is exactly one usable Notepad window open? */
  async probe(): Promise<{ notepad: boolean; reason: string | null }> {
    const reply = await this.#request({ op: "probe" });
    return { notepad: reply.notepad === true, reason: reply.reason ?? null };
  }

  /** Bring the Notepad window to the front. Used by the harness between runs. */
  async focus(): Promise<void> {
    await this.#request({ op: "focus" });
  }

  /** Read-only, for debugging: what UI Automation reports at a grid point. */
  async describe(x: number, y: number): Promise<string> {
    const reply = await this.#request({ op: "describe", x, y });
    return reply.text ?? "";
  }

  /** Read-only: the text of Notepad's active tab, for checking a run's result. */
  async readText(): Promise<string> {
    const reply = await this.#request({ op: "read_text" });
    if (typeof reply.text !== "string") throw new Error("desktop worker sent no text");
    return reply.text;
  }

  async screenshot(): Promise<WindowShot> {
    const reply = await this.#request({ op: "screenshot" });
    if (
      typeof reply.png !== "string" ||
      typeof reply.width !== "number" ||
      typeof reply.height !== "number"
    ) {
      throw new Error("desktop worker sent an incomplete screenshot");
    }
    return { png: reply.png, width: reply.width, height: reply.height };
  }

  async click(x: number, y: number): Promise<void> {
    await this.#request({ op: "click", x, y });
  }

  async typeText(text: string): Promise<void> {
    // Base64 so non-ASCII text survives the console code page.
    await this.#request({ op: "type", text: Buffer.from(text, "utf8").toString("base64") });
  }

  async pressKeys(chord: string): Promise<void> {
    await this.#request({ op: "key", chord });
  }

  close(): void {
    this.#child.stdin.end();
    this.#child.kill();
  }
}

/** A 1x1 white PNG. */
const BLANK_PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4//8/AAX+Av4N70a4AAAAAElFTkSuQmCC";

/** Records actions instead of performing them. For tests and `--dry-run`. */
export class FakeDesktop implements Desktop {
  readonly actions: string[] = [];
  readonly #delayMs: number;

  constructor(delayMs = 0) {
    this.#delayMs = delayMs;
  }

  async #wait(): Promise<void> {
    if (this.#delayMs > 0) await new Promise((resolve) => setTimeout(resolve, this.#delayMs));
  }

  async screenshot(): Promise<WindowShot> {
    await this.#wait();
    this.actions.push("screenshot");
    return { png: BLANK_PNG, width: 1, height: 1 };
  }

  async click(x: number, y: number): Promise<void> {
    await this.#wait();
    this.actions.push(`click ${x},${y}`);
  }

  async typeText(text: string): Promise<void> {
    await this.#wait();
    this.actions.push(`type ${JSON.stringify(text)}`);
  }

  async pressKeys(chord: string): Promise<void> {
    await this.#wait();
    this.actions.push(`key ${chord}`);
  }
}
