# Progress log

Hand-over notes between work sessions. Newest first. Each entry: date, work
package, what changed, what is verified, what is left.

## 2026-12-16 · First CI run on GitHub

First push to `main` (`ae24f1b`), repository still private:

- CI: `Checks (windows-latest)`, `Checks (ubuntu-latest)` and
  `Dependencies (cargo-deny)` passed.
- Security: `Secret scan (gitleaks)` passed. All three CodeQL jobs failed in
  the analyse step with "Resource not accessible by integration" (reading
  the workflow run): the job lacked `actions: read`, which private
  repositories need.
- Fix on branch `fix/codeql-actions-read`: add `actions: read` to the CodeQL
  job. Not yet verified on GitHub. While the repository is private, the
  upload may still fail if code scanning is not available on the plan;
  making the repository public removes that limit.

## 2026-12-16 · Phase 0 · P0.6 ADRs and threat model

Branch: `chore/p0-foundation` (uncommitted).

- `docs/adr/`: index, template, and ADRs 0001–0005, all **Proposed**:
  0001 stack, 0002 vendor tool runs the loop, 0003 MCP as the tool
  interface, 0004 Apache-2.0 with DCO, 0005 reuse of Freefall's safety
  rules (reviewed at Freefall commit `49a36d7`).
- `docs/threat-model.md`: outline with assets, actors, trust boundaries,
  twelve threats mapped to work packages, and open questions.

Done when (build plan): the maintainer approves each ADR and changes its
status to Accepted. ADR 0002 also waits on P0.8 and P0.9.

Follow-ups recorded in the ADRs: phase-1 gate turns Alt+F4 from deny to
confirm (ADR 0005); add a DCO check on pull requests (ADR 0004).

## 2026-12-16 · Phase 0 · P0.5 CI

Branch: `chore/p0-foundation` (uncommitted).

- `.github/workflows/ci.yml`: `Checks` matrix on `windows-latest` and
  `ubuntu-latest` (Rust format, clippy, nextest plus doc tests, Biome, type
  check, agent tests, all through the `just` recipes), and a separate
  `cargo-deny` job.
- `.github/workflows/security.yml`: gitleaks over full history, CodeQL
  (`actions`, `javascript-typescript`, `rust`, `security-extended` queries),
  on push, pull request and weekly.
- `.github/dependabot.yml`: weekly grouped updates for Actions, Cargo and
  npm, with a 7-day cooldown on new releases.
- Hardening: every action pinned to a full commit SHA with its tag in a
  comment; `permissions: {}` at workflow level, each job asks for
  `contents: read` (CodeQL adds `security-events: write`);
  `persist-credentials: false` on every checkout.

Pinned versions (resolved from the GitHub API on 2026-12-16): checkout
v7.0.1, setup-node v7.2.0, pnpm/action-setup v6.1.1, rust-cache v2.9.3,
install-action v2.91.2, gitleaks-action v3.0.0, codeql-action v4.39.7.

Verified locally: all workflow and template YAML parses; no `uses:` without a
SHA pin; every input used exists in the pinned `action.yml`;
`pnpm install --frozen-lockfile` succeeds. **Not verified:** the workflows
have not run on GitHub yet. They run on the first push.

Maintainer settings on GitHub (not files): turn on private vulnerability
reporting and Dependabot alerts; leave CodeQL "default setup" off, because
`security.yml` is an advanced setup and the two conflict; after the first
green run, protect `main` and require the `Checks (…)`, `Dependencies
(cargo-deny)`, `Secret scan (gitleaks)` and `CodeQL (…)` checks.

## 2026-12-16 · Phase 0 · P0.2, P0.3, P0.4

Branch: `chore/p0-foundation` (uncommitted; the maintainer commits).

- **P0.3 guardrails:** `CLAUDE.md`, `.claude/settings.json` (deny rules for
  commit, push, tag, merge, rebase, PR and release commands in both Bash and
  PowerShell; deny reads of vendor credential folders), this log.
- **P0.2 community and policy files:** LICENSE (Apache-2.0), NOTICE, README,
  SECURITY, CODE_OF_CONDUCT, CONTRIBUTING (DCO), CHANGELOG, issue and PR
  templates, CODEOWNERS.
- **P0.4 workspace skeleton:** Cargo workspace (`crates/core`, `crates/gate`,
  `crates/protocol`), pnpm workspace (`agent/`, `ui/` placeholder), toolchain
  and lint configs, `deny.toml`, `justfile`.

New dependencies (all dev-only, versions pinned exactly):

- `@biomejs/biome` 2.6.11 (root): one tool for TypeScript, JSON and Markdown
  lint and format, replacing ESLint plus Prettier.
- `typescript` 7.0.2 and `@types/node` 26.6.12 (`agent/`): type checking.
  Tests run on Node's built-in test runner with native type stripping, so no
  test framework or build step is needed.
- Rust crates: none. The three crates use only `std`.

Verified on Windows 11 (build 26300), Rust 1.100.1, Node 26.14:

- `cargo fmt --check`: clean.
- `cargo clippy --workspace --all-targets --locked -D warnings`: no warnings.
- `cargo test --workspace`: 16 passed (core 7, gate 3, protocol 6).
- `cargo deny check`: advisories, bans, licences, sources ok.
- `biome ci .`: clean. `tsc --noEmit`: clean. `node --test`: 3 passed.
- `just ci` (just 1.59.0) run end to end: exit code 0, nextest 16 of 16
  passed.

Left in phase 0: P0.5 CI workflows, P0.6 ADRs 0001–0005 and threat-model
outline, P0.7 Freefall VM spike, P0.8 engine-latency spike. P0.1 and P0.9 are
the maintainer's.
