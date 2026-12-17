# Spike P0.7: Freefall on real Windows

Status: **done.** All four of Freefall's real-desktop tests pass on Windows,
as of Freefall commit `4fbea32` (2026-12-16) and later. At the commit ADR 0005
reviewed (`49a36d7`), three ran and passed and one was silently skipped.

## Question

Do Freefall's four real-desktop tests pass on a real Windows desktop?

When ADR 0005 was written, Freefall's Windows README said these tests had
only been type-checked, because its `windows-latest` CI job was not running.
Skyarc's gate reuses Freefall's safety rules (ADR 0005), and `crates/core`
does the same jobs (capture, UI Automation, input, hooks). Knowing which of
Freefall's Windows parts work tells us what to trust.

Done when (build plan): this page shows pass or fail for each of the 4
desktop tests. Results are recorded whatever they are.

## Method

The plan was to run the tests in a throwaway VirtualBox VM. Before that
happened, Freefall's own CI started running them on GitHub's hosted Windows
runner, which is also a virtual machine with a real interactive desktop. That
answers the question, so the VM step was dropped.

Freefall's CI runs each test in its own process with
`FREEFALL_WINDOWS_E2E=1`, and runs its brain with a scripted fake model (no
API keys). We did not rely on the green check: a Freefall e2e test that is
not enabled returns early and still reports "1 passed". So for each run we
read the job log and checked that:

- `FREEFALL_WINDOWS_E2E` was set for the step;
- no line says `skipped:`;
- each test printed its own `ok`, and took a plausible time (a skipped test
  finishes in 0.00 s).

Runner: GitHub-hosted `windows-2025-vs2026` image, one display at 1024×768,
Python 3.12.10.

## Results

At Freefall `main`, commit `8fc22dd` (Freefall 0.3.0, 2026-12-17),
[run 49992238722](https://github.com/walidboulanouar/freefall/actions/runs/49992238722),
job `rust-windows`:

| Test                                                                 | What it shows                                                                                   | Result   | Seconds |
| -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | -------- | ------- |
| `private_background_session_types_and_presses_through_ui_automation` | Private mode types and presses a button through UI Automation, never reading the password field | **pass** | 1.45    |
| `full_screen_capture_sends_the_primary_display`                      | Full-screen capture returns a JPEG of the primary display (1024×768 frame)                      | **pass** | 0.24    |
| `the_hooks_see_the_users_escape_twice_and_ignore_the_agents`         | Esc twice from the user stops everything; the agent's tagged Esc is ignored                     | **pass** | 0.61    |
| `drive_holds_are_tracked_released_and_kept_on_the_target`            | Held keys are tracked and released; clicks off the target window are refused                    | **pass** | 0.18    |

Baseline: Freefall's ordinary Windows client tests passed in the same job.
That run's overall result is "failure" because of Freefall's Python and
leak-scan jobs; the Windows job passed.

The same four passed, with no skips, in every CI run on `main` since the CI
fix:

| Freefall commit | Date (UTC)       | Run                                                                                 | Private-mode test |
| --------------- | ---------------- | ----------------------------------------------------------------------------------- | ----------------- |
| `4fbea32`       | 2026-12-16 15:56 | [49839181156](https://github.com/walidboulanouar/freefall/actions/runs/49839181156) | pass, 1.24 s      |
| `9f629e4`       | 2026-12-16 16:58 | [49852882452](https://github.com/walidboulanouar/freefall/actions/runs/49852882452) | pass, 1.36 s      |
| `4ddb9ab`       | 2026-12-16 21:40 | [49911748860](https://github.com/walidboulanouar/freefall/actions/runs/49911748860) | pass, 1.55 s      |
| `8fc22dd`       | 2026-12-17 06:28 | [49992238722](https://github.com/walidboulanouar/freefall/actions/runs/49992238722) | pass, 1.45 s      |

At the commit ADR 0005 reviewed, `49a36d7`
([run 49731175771](https://github.com/walidboulanouar/freefall/actions/runs/49731175771)):
capture, hooks and drive passed. **The private-mode test was skipped but
reported "ok"** (`skipped: set FREEFALL_PYTHON to a Python with the brain
installed`, 0.00 s). The workflow set `FREEFALL_PYTHON` in an earlier step
only. Freefall fixed that in `4fbea32` by writing it to `$GITHUB_ENV`.

GitHub deletes these logs after 90 days; the lines above were copied on
2026-12-17.

## Findings

1. **Freefall's Windows desktop layer works** on a Windows Server 2025
   desktop: capture, UI Automation reads and actions in Private mode, tagged
   `SendInput`, the low-level hooks and the Esc-twice kill switch. Skyarc can
   rely on the same Windows APIs for P1.3 to P1.6.
2. **Real-desktop tests run on GitHub's hosted Windows runner.** P1.7 does
   not need a VM: Skyarc's desktop tests can run in CI on `windows-latest`,
   one process per test, as Freefall's do.
3. **A skipped test must never look like a pass.** Freefall's tests return
   early when their environment is missing, and cargo counts that as a pass;
   its CI hid a skipped test that way for at least one commit. In Skyarc,
   desktop tests should fail, not return, when CI asks for them and something
   is missing, and CI should check that each one really ran.
4. **Freefall has moved on since ADR 0005's review.** 0.3.0 adds Windows
   consent before the first frame and new gate rules (Return in a focused
   chat or text field asks first; a confirmation never approves itself or
   takes typed-ahead keys). ADR 0005's tables should be checked against it.
5. **Windows 11 Notepad typing:** Freefall types one character per
   `SendInput` call with a 15 ms pause, after bursts lost or repeated
   characters. P0.8 found the same and used 12 ms.

## Limits

- A hosted CI runner is a virtual machine: one display at 1024×768, 100 %
  scaling, no real GPU. Nothing here covers 125–200 % scaling, several
  monitors, or real graphics hardware. P1.2 and P1.5 cover those for Skyarc.
- The tests drive Freefall's own fixture app, not real applications.
- Drive mode is tested only through the input backend; Freefall's Windows
  program still refuses `--mode drive`.
- We read Freefall's CI logs; we did not run the tests ourselves.
