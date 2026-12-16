# 0001. Rust core, TypeScript agent runtime, Tauri 2 UI

- Status: Proposed
- Date: 2026-12-16
- Deciders: maintainer

## Context

Skyarc watches the screen and drives the mouse and keyboard on Windows first,
then macOS and Linux. Three kinds of work pull in different directions:

- **Desktop access** needs low-level Windows APIs: Windows.Graphics.Capture
  and DXGI for capture, UI Automation for the element tree, `SendInput` and
  low-level keyboard hooks for input and the kill switch, Per-Monitor-V2 DPI
  awareness. It must be fast, memory-safe and hard to crash.
- **The agent runtime** talks to model vendors and their tools. The MCP SDK,
  the Agent Client Protocol (ACP) client and the vendors' own SDKs are most
  complete in TypeScript.
- **The UI** is a small always-on-top overlay and a settings window that
  must start fast and stay light.

## Decision

1. **`crates/core` (Rust)** owns everything that touches the desktop, through
   the `windows` crate. OS-facing code sits behind traits with fakes for
   tests. `unsafe` is allowed only here, each block with a `// SAFETY:`
   comment.
2. **`crates/gate` (Rust)** owns the safety policy (ADR 0005). It runs in the
   core process, so a fault in the agent runtime cannot skip it.
3. **`agent/` (TypeScript on Node.js)** owns the engine adapters (ADR 0002)
   and the MCP server (ADR 0003).
4. **`ui/` (Tauri 2)** is the shell: overlay, confirmations, settings. It
   reuses the Rust core in-process.
5. **Core and agent talk JSON-RPC 2.0 over a named pipe** whose security
   descriptor admits only the current user's SID. Message types live in
   `crates/protocol`, with a JSON Schema the TypeScript side is generated or
   checked from.
6. **Audit records go to a local SQLite database**, written by the core.

## Alternatives considered

- **All Rust, including the agent runtime.** Fewer processes and one
  toolchain, but the Rust MCP and ACP libraries lag the TypeScript ones and
  every vendor change would need a port. Revisit once they catch up.
- **All TypeScript with native add-ons.** Faster to start, but input hooks
  and capture in a garbage-collected runtime risk dropped events, and
  native add-ons bring their own build pain.
- **Python, as Freefall does.** Good libraries, but packaging a signed
  Windows app with a Python runtime is heavy, and Freefall itself is moving
  its brain to Rust.
- **C# / .NET.** Excellent Windows APIs, but a weaker story for the later
  macOS and Linux ports and for the vendor SDKs.
- **Electron for the UI.** Familiar, but a much larger install and memory
  footprint than Tauri for a small overlay.

## Consequences

- Two languages and two package managers; `just ci` runs both.
- The pipe and its schema are a real interface: breaking changes bump
  `PROTOCOL_VERSION`.
- The security boundary is clear: the agent runtime asks, the core decides
  and acts.
- macOS and Linux ports replace `crates/core` back-ends, not the design.
