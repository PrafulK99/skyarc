# Spike P0.8: plan-engine speed

Throwaway code. It answers one question for gate G0: when a vendor's own CLI
runs the loop on a user's plan, how long does one simple desktop step take?
Nothing here is reused by the product; `agent/` and `crates/core` replace it.

## What it does

- `src/server.ts`: a minimal MCP server (stdio, JSON-RPC) with four tools,
  `screenshot`, `click`, `type_text` and `press_key`, confined to one Notepad
  window. It logs the start and end time of every tool call.
- `src/desktop-worker.ps1`: the Windows side, a PowerShell process that
  compiles a small C# helper once and then captures, clicks and types.
- `src/run.ts`: the harness. It starts the engine on each task, records when
  the engine started and exited, reads the tool-call log and writes a table:
  start-up time, seconds per step (model thinking plus tool time), tool calls
  against the minimum needed, and the token usage the engine reports.
- `src/fake-engine.ts` and the fake desktop: scripted stand-ins, so the whole
  pipeline is tested without a model or a screen.

The three tasks (`src/engines.ts`): type a sentence; replace the text with three
lines; use the Edit menu to select all, then type a word.

## Safety

This spike does not go through `crates/gate`. It relies on its own narrower
limits instead:

- **One tab only.** Every action is refused unless Notepad's active tab is the
  spike file (`--notepad-title`, default `skyarc-spike`), so other tabs are
  never typed into or cleared.
- **No tab names.** Screenshots and the click grid start at Notepad's menu
  bar: the tab bar and title bar (other files' names, the close button) are
  never captured or clickable. If the menu bar cannot be found, the tools
  refuse to act.
- **Named targets refused.** A click is checked through UI Automation, inside
  menus too, and refused if it lands on Paste (your clipboard), Open, Save, New
  window or tab, Print, Close, Exit, Search with Bing, Copilot or Settings, or
  on something UI Automation cannot identify. It is also refused if another
  window covers the point.
- **Notepad must be in front.** Typing and keys are refused otherwise, and
  typing stops at the next character if Notepad loses focus. **To stop a run,
  click any other window.** Ctrl+C in the terminal also works.
- **Short key list.** Enter, Tab, Escape, arrows, Ctrl+A, Ctrl+Z and a few
  others. No Ctrl+S, Ctrl+V, Alt+F4 or Win keys. Text is limited to 500
  characters with no control characters.
- **Engine limits.** Claude runs with `--tools ""` (no Bash, file or web
  tools), only this server's four tools allowed, `--strict-mcp-config`, in an
  empty temporary folder, without saving the session. Permissions are never
  skipped. Each run stops after `--max-turns` (15) or `--timeout` (180 s).

## Run it

Dry run first. It uses the fake engine and fake desktop, so nothing on screen
is touched and no plan usage is spent:

```powershell
node spikes/engine-latency/src/run.ts --engine fake --dry-run
```

Real run with Claude Code, signed in to your plan:

1. Create an empty file and open it, so the active tab is the spike file:

   ```powershell
   New-Item -ItemType File "$env:TEMP\skyarc-spike.txt" -Force; notepad "$env:TEMP\skyarc-spike.txt"
   ```

   Keep exactly one Notepad window, not minimised.

2. Run, from the repository root:

   ```powershell
   node spikes/engine-latency/src/run.ts --engine claude --repeat 3
   ```

3. Type `yes` when asked. Each task runs three times (nine runs in all, about
   3 minutes). The harness clears the spike tab before each run and checks the
   text afterwards. Don't use the mouse or keyboard while it runs.

Options: `--task type|lines|menu|all`, `--repeat N`, `--model NAME`,
`--max-turns N`, `--timeout SECONDS`, `--yes` (skip the question).

Results go to `spikes/engine-latency/results/<time>/`, which git ignores:
`summary.md` (the table), `stats.json`, and for each run the engine's stream,
the tool-call log and any stderr. The stream files contain the screenshots, so
they stay local. Copy `summary.md` into `docs/spikes/engine-latency.md`.

## Antigravity

The Antigravity desktop app does not include the `agy` CLI, so this engine is
not checked yet and the harness refuses it unless you pass
`--allow-unverified`. Once `agy` is installed:

1. Check `agy --help` for its headless (`-p`) and model flags, and correct
   `ENGINES.antigravity` in `src/engines.ts`.
2. Register this MCP server in Antigravity's MCP settings, with the same
   `command`, `args` and `env` the harness writes to `mcp.json`.
3. Set `verified: true` and run `--engine antigravity`.

## What the numbers mean

- **Start-up**: engine launch to the first tool call. This includes the CLI
  starting, connecting to this server and the first model turn.
- **Step**: from the end of one tool call to the end of the next, so model
  thinking plus tool time. The first call is counted in start-up, not as a
  step.
- **Think**: the model part of a step alone.
- **G0**: passes when the median step for an engine is under 5 s.
- **API-equivalent USD**: Claude Code's own estimate of what the run would cost
  at API prices. On a plan nothing is charged, but it shows how much of the
  plan's allowance a task uses relative to others.
