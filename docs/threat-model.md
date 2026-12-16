# Threat model (outline)

Status: outline, phase 0. Each section grows as the matching work package
lands; every phase-1 work package that touches a boundary below updates it.

## 1. What we protect

| Asset                                        | Why it matters                                     |
| -------------------------------------------- | -------------------------------------------------- |
| The user's desktop session                   | Skyarc can click, type and press keys as the user. |
| Files and accounts reachable from it         | One wrong action can delete, send, buy or leak.    |
| Vendor sign-ins (Claude, Antigravity, Codex) | Misuse can get the user's plan suspended.          |
| API keys the user gives Skyarc               | Direct cost and account access.                    |
| Screen captures and the audit log            | May contain anything that was on screen.           |
| The kill switch                              | The user's last line of control.                   |

## 2. Who or what can cause harm

- **Content on screen**: web pages, emails, documents and chat messages
  that contain instructions aimed at the model (prompt injection).
- **The model itself**: misreads the screen, clicks the wrong thing, or
  follows a bad plan.
- **Another process or user on the same machine** trying to talk to the
  core's pipe or read Skyarc's data.
- **A compromised dependency or vendor CLI update** (supply chain).
- **A malicious MCP client** that is not the engine Skyarc started.
- **Out of scope:** an attacker who is already administrator on the machine;
  attacks on the vendors' own services.

## 3. Trust boundaries

```
 screen content ──(untrusted)──▶ capture ─▶ model (vendor CLI or own loop)
                                                   │ MCP tool call (untrusted)
                                                   ▼
                                      agent runtime (TypeScript)
                                                   │ JSON-RPC, named pipe
                                                   ▼
                     safety gate (Rust) ─▶ desktop core (Rust) ─▶ SendInput
                           │
                           └─▶ confirmation in UI ◀── user (trusted)
```

1. **Screen → model.** Everything captured is data, never instructions.
2. **Model → MCP tools.** Every tool call is untrusted input: validated
   against its schema, then judged by the gate.
3. **Agent runtime → core (pipe).** Only the current user's processes may
   connect. The core does not trust the runtime's judgement on safety.
4. **Core → OS.** Only actions the gate allowed, or the user confirmed,
   reach `SendInput`.
5. **Skyarc → vendor CLIs.** Skyarc starts them; it never reads their
   credentials or changes their binaries (ADR 0002).

## 4. Threats and planned mitigations

| #   | Threat                                                           | Boundary | Planned mitigation                                                                                                       | Work package   |
| --- | ---------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------ | -------------- |
| T1  | Prompt injection on screen leads to a harmful action             | 1, 2     | Gate rules (ADR 0005); confirm before send, delete, close, buy; model told screen text is data                           | P1 gate        |
| T2  | Model types a shell command into a terminal                      | 2        | Deny dangerous shell text, normalised against obfuscation, fail closed                                                   | P1 gate        |
| T3  | Model types text with a line break that submits a form           | 2        | Multi-line text needs confirmation                                                                                       | P1 gate        |
| T4  | Chord built from held modifier plus typed text (Ctrl held + "w") | 2        | Gate evaluates each typed character as a chord under held keys                                                           | P1 gate        |
| T5  | Another local process drives the core through the pipe           | 3        | Pipe security descriptor admits only the current user's SID; per-session token                                           | P1 pipe        |
| T6  | A rogue MCP client calls Skyarc's tools                          | 2        | MCP server bound to the engine process Skyarc started (stdio); no network listener                                       | P1 MCP         |
| T7  | Confirmation prompt spoofed or clicked by the agent itself       | 4        | Confirmations in Skyarc's own UI; core ignores its own injected input (`dwExtraInfo` tag) when reading the user's answer | P1 input       |
| T8  | Kill switch blocked or delayed                                   | 4        | Low-level keyboard hook in the core, independent of the runtime; Esc twice stops all input at once                       | P1 kill switch |
| T9  | Vendor credentials read or leaked                                | 5        | Never read vendor stores; Claude Code deny rules in repo; tests that no code path opens those paths                      | P1 engines     |
| T10 | Sensitive screen content leaks through logs or captures          | —        | Captures stay in memory by default; audit log stores actions, not images; redaction for password fields                  | P1 audit       |
| T11 | Compromised dependency or action                                 | —        | Locked dependency files, cargo-deny, Dependabot with a 7-day cooldown, actions pinned to commit SHAs, CodeQL, gitleaks   | P0.5 (done)    |
| T12 | Skyarc acts on the wrong window after focus changes              | 4        | Each action names its target window; core checks the foreground window before input                                      | P1 input       |

## 5. Open questions

- How long may a confirmation wait before it counts as "no"?
- Should the audit log be encrypted at rest (DPAPI), and who can read it?
- Which actions, if any, may run unattended with confirmations off?
- How do we test prompt-injection resistance repeatably (a fixed corpus of
  hostile pages and documents)?
- What does the gate do with UI Automation elements marked as password
  fields?
