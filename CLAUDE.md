# Skyarc: instructions for Claude Code

Skyarc is a Windows-first desktop agent: voice plus screen, driven by the
user's own AI plan (Claude, Antigravity, ChatGPT) or an API key. Licence
Apache-2.0. Status: pre-alpha, phase 0 (foundation).

## Hard rules

1. **Write code and run tests only. Never commit, push, tag, merge, rebase or
   open pull requests.** Leave every change uncommitted for the maintainer,
   who reviews and commits by hand. Read-only git (`status`, `diff`, `log`,
   `show`) is fine. `.claude/settings.json` denies the write commands; do not
   try to work around it (`git -C`, aliases, scripts).
2. **Never read, copy or log vendor credentials**: `~/.claude/`,
   `~/.codex/`, `~/.gemini/`, Antigravity's store, Windows Credential Manager
   entries. Plan-powered engines run the vendor's own unmodified CLI, which
   handles its own sign-in.
3. **Never modify vendor binaries** or call vendor model endpoints with a
   user's subscription token. No pooled or shared accounts.
4. **The safety gate lives in the tools** (`crates/gate`). Every desktop
   action passes through it, whatever engine asked for it.
5. **No new dependency without saying why** in the change summary and in
   `docs/progress.md`. Prefer the standard library and crates already in
   `Cargo.lock`.

## Layout

| Path               | What                                                                     |
| ------------------ | ------------------------------------------------------------------------ |
| `crates/core`      | Windows desktop layer: capture, UI Automation, input, hooks, kill switch |
| `crates/gate`      | Action policy: allow / confirm / deny, audit records                     |
| `crates/protocol`  | JSON-RPC messages shared by core and agent                               |
| `agent/`           | TypeScript runtime: MCP server, engine adapters                          |
| `ui/`              | Tauri 2 shell (placeholder until phase 2)                                |
| `docs/adr/`        | Architecture decision records                                            |
| `docs/progress.md` | Hand-over log: read first, update last                                   |

## Working method

- One work package (P0.x, P1.x …) per session. Read `docs/progress.md`
  first.
- Tests first. OS-facing code goes behind a trait with a fake for tests.
- `just ci` must pass with zero warnings before you report done. It runs
  `cargo fmt --check`, `cargo clippy -D warnings`, `cargo nextest`,
  `cargo deny check`, and Biome plus tests for `agent/`.
- Finish by updating `docs/progress.md` and `CHANGELOG.md` (Unreleased), then
  list the changed files for the maintainer to review.

## Style

- Rust: edition 2024, `rustfmt.toml` settings, no `unwrap()` outside tests,
  `unsafe` only in `crates/core` with a `// SAFETY:` comment.
- TypeScript: strict mode, ES modules, Biome formatting.
- Commit messages (written by the maintainer) follow Conventional Commits
  with a DCO `Signed-off-by` line.
