# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html) (0.x while
pre-release).

## [Unreleased]

### Fixed

- CodeQL jobs failed at the analyse step on a private repository: they now
  have `actions: read` permission.

### Added

- Project foundation: licence, policy and community files, contributor
  guardrails for Claude Code.
- Cargo workspace with `skyarc-core`, `skyarc-gate` and `skyarc-protocol`.
- pnpm workspace with the `@skyarc/agent` package and a `ui/` placeholder.
- `just ci`: format check, clippy, tests, cargo-deny, Biome.
- GitHub Actions: CI on Windows and Ubuntu, cargo-deny, gitleaks and CodeQL,
  all actions pinned to commit SHAs with read-only tokens; Dependabot for
  Actions, Cargo and npm.
- Architecture decision records 0001–0005 (proposed) and a threat-model
  outline.
- P0.8 engine-latency spike (`spikes/engine-latency/`): a Notepad-only MCP
  server and timing harness. Claude Code passes gate G0 (model turn 2.3 s
  median, 3.4 s p90); results in `docs/spikes/engine-latency.md`. Antigravity
  not yet measured.
- P0.7 Freefall-on-Windows spike: Freefall's four real-desktop tests pass on
  GitHub's hosted Windows runner (from Freefall commit `4fbea32`); results and
  findings in `docs/spikes/freefall-windows.md`.
