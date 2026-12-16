# Spike: plan-engine speed (P0.8)

Status: **Claude Code measured, passes G0. Antigravity not measured** (`agy`
CLI not installed).

Question for gate G0: when the vendor's own CLI runs the loop on the user's
plan (ADR 0002), does one simple desktop step finish in under 5 seconds?

## Answer

For Claude Code, yes. Across 9 runs on 3 Notepad tasks, one model turn took
**2.3 s at the median and 3.4 s at p90**. The slowest of 23 turns took 5.9 s.
Start-up, from launch to the first tool call, took 3–6 s. Every run left the
correct text in Notepad.

## Method

Code and run instructions: `spikes/engine-latency/`.

- A minimal MCP server gives the engine four tools: `screenshot`, `click`,
  `type_text` and `press_key`. Every call is time-stamped. They act only on
  one Notepad tab, seen from its menu bar down.
- Before each run, the harness brings Notepad to the front and clears the
  spike tab. After the run, it reads the tab's text through UI Automation and
  compares it with the expected text.
- Each run starts `claude -p` in an empty temporary folder, with no built-in
  tools, only the four spike tools allowed, and no saved session.

| Task    | What the engine must do                                 | Fewest tool calls | Expected text       |
| ------- | ------------------------------------------------------- | ----------------- | ------------------- |
| `type`  | Click the text area and type a sentence                 | 3                 | `Hello from Skyarc` |
| `lines` | Select all, replace with three lines                    | 4                 | `one` `two` `three` |
| `menu`  | Open the Edit menu, choose Select all, then type a word | 5                 | `done`              |

Measures:

- **Model turn**: a gap of at least 250 ms between one tool call ending and
  the next starting. Claude often sends several tool calls in one turn, with
  no model time between them, so this is the fairest measure of model speed.
  It is the G0 measure.
- **Step**: from the end of one tool call to the end of the next, so it
  includes tool time. Steps inside one turn are short.
- **Start-up**: from launch to the first tool call. It includes the CLI
  starting, connecting to the server and the first model turn.

Harness check: with a fake engine set to think for 0.3 s, the harness
measured 0.3 s on all 24 steps.

## Results: Claude Code

Measured on 2026-12-16 on Windows 11 (build 26300), with Claude Code 2.1.335
on the maintainer's plan. The model was the CLI default,
`claude-sonnet-5-5`. Each task ran 3 times.

### Per task

| Task    | Correct text | Mean total s | Model turn p50 / p90 s | Step p50 / p90 s | Mean tool calls (fewest) | Mean output tokens | Mean cache-read tokens | API-equiv. USD per task |
| ------- | ------------ | ------------ | ---------------------- | ---------------- | ------------------------ | ------------------ | ---------------------- | ----------------------- |
| `type`  | 3 of 3       | 7.9          | 1.5 / 1.6              | 0.4 / 1.7        | 4.0 (3)                  | 251                | 11,508                 | 0.025                   |
| `lines` | 3 of 3       | 8.4          | 1.6 / 2.6              | 0.3 / 1.9        | 4.3 (4)                  | 274                | 10,967                 | 0.022                   |
| `menu`  | 3 of 3       | 23.7         | 2.4 / 3.8              | 1.9 / 3.1        | 10.7 (5)                 | 756                | 48,072                 | 0.051                   |
| All     | 9 of 9       |              | **2.3 / 3.4**          | 0.5 / 2.9        |                          |                    |                        |                         |

Notes on the table:

- Total time is Claude Code's own `duration_ms`.
- Start-up was recorded for the `menu` runs only: 5.7 s, 3.4 s and 3.1 s. A
  trial `type` run measured 4.0 s. The `type` and `lines` runs come from a
  session whose summary was lost when it aborted, and their start-up was not
  saved.
- All figures leave out one aborted `menu` run that hit a harness bug. The
  bug is fixed, as described under Findings. None of the 57 tool calls in
  the 9 runs failed.
- API-equivalent USD is Claude Code's estimate at API prices. On a plan
  nothing is charged; it shows how much of the plan's allowance each task
  uses relative to the others.

### Tool time

| Tool         | Calls | p50 ms | p90 ms |
| ------------ | ----- | ------ | ------ |
| `screenshot` | 27    | 159    | 532    |
| `click`      | 15    | 127    | 423    |
| `type_text`  | 12    | 170    | 313    |
| `press_key`  | 3     | 28     | 28     |

The tools take a fraction of a step; the model takes most of it. A click
runs a UI Automation check and a screenshot crops the window, and those
account for their p90.

## Findings

1. **G0 passes for Claude Code.** Model turns run at about 2–3 s, under half
   the limit. One turn in 23 went over 5 s.
2. **Start-up of 3–6 s is the largest single cost of a short task.** The
   product should keep one engine session alive across tasks, not launch the
   CLI per request. This affects the design of the engine adapters (ADR 0002).
3. **Menus cost the most.** The `menu` task took about 3× the time and plan
   usage of the others. Claude took about 11 tool calls where 5 would do,
   mostly extra screenshots to check each menu step. Prefer UI Automation
   actions and keyboard paths over clicking through menus, and send smaller
   screenshots.
4. **Plan usage per simple task is small.** One run of these tasks costs about
   $0.02–0.05 at API prices. Most of the input is cache reads, 11k–48k
   tokens, which repeat the system prompt and earlier screenshots.
5. **Windows 11 Notepad is not classic Notepad.** These shaped the product's
   desktop layer:
   - A burst of injected Unicode characters arrives garbled ("Hello
     ccccccccccc"); typing one character at a time fixes it.
   - Its menus are separate, owned pop-up windows.
   - UI Automation's lookup by point returns only the pop-up's container,
     so the element under the cursor has to be searched for inside it.
   - It restores earlier tabs, so a screenshot of the whole window can show
     the names of other files.
6. **Safety lessons for the product's gate and tools:**
   - Capture only the area a task needs.
   - Refuse to act unless the target is exactly the expected document.
   - Check the named target of every click, such as Paste, Open or Copilot,
     not only its position.
   - Verify the outcome independently instead of trusting the engine's
     report. In the trial, the engine reported the garbled text honestly,
     but the harness had still counted the run as OK.

## Not measured

- **Antigravity (`agy -p`)**: only the desktop app (2.1.4) is installed, without
  the CLI. Its command line and MCP registration are unchecked, so the harness
  refuses to run it. Needed before ADR 0002 can be accepted for that engine.
- **Other models and settings**: the CLI default model only, one machine, a
  small sample (9 runs, 23 model turns).
