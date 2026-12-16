# Skyarc

A Windows-first desktop agent you talk to. Skyarc sees your screen, works
your apps with the mouse and keyboard, and asks before anything risky. It runs
on the AI plan you already pay for (Claude, Antigravity or ChatGPT) or on an
API key.

> **Status: pre-alpha.** Phase 0 (foundation). Nothing here is usable yet.
> Do not run it on a machine with data you care about.

> Skyarc is an independent open-source project. It is **not affiliated with,
> endorsed by, or sponsored by OpenAI, Anthropic or Google.**

## How it works

```
 you ──voice/text──▶ Skyarc UI (Tauri)
                         │
                         ▼
                agent runtime (TypeScript)
                 │                     │
     plan engine │                     │ API engine
  (vendor's own CLI,                (Skyarc's own loop,
   signed in by you)                 your API key)
                 │                     │
                 └──── MCP tools ──────┘
                         │
                         ▼
              safety gate (Rust) ──▶ desktop core (Rust)
              allow / confirm / deny   capture · UI Automation · input
```

- **Plan engines** start the vendor's unmodified command-line tool (Claude
  Code, Antigravity, Codex) that you signed in to yourself. That tool runs
  the agent loop and calls Skyarc's desktop tools over MCP. Skyarc never
  reads or stores your vendor credentials.
- **The safety gate** checks every action, whichever engine asked for it.
  Press **Esc twice** to stop everything.

## Repository layout

| Path              | What                                    |
| ----------------- | --------------------------------------- |
| `crates/core`     | Windows desktop layer                   |
| `crates/gate`     | Action policy and audit records         |
| `crates/protocol` | Messages shared by core and agent       |
| `agent/`          | TypeScript agent runtime and MCP server |
| `ui/`             | Tauri 2 shell (placeholder)             |
| `docs/`           | ADRs, progress log, spikes              |

## Building

Requirements: Windows 10 or 11, Rust (the version in `rust-toolchain.toml`,
installed by rustup), Node.js 22+, pnpm 10, and
[`just`](https://github.com/casey/just), `cargo-deny` and `cargo-nextest`.

```sh
pnpm install
just ci        # format check, lint, tests, licence and advisory checks
```

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Security issues: see
[SECURITY.md](SECURITY.md).

## Licence

[Apache-2.0](LICENSE).
