# 0003. MCP is the one tool interface for every engine

- Status: Proposed
- Date: 2026-12-16
- Deciders: maintainer

## Context

Skyarc has several engines (ADR 0002): vendor CLIs that run their own loop,
and Skyarc's own loop for API keys and local models. All of them need the
same desktop tools: look at the screen, read the UI tree, click, type, press
keys, scroll. Claude Code, Antigravity and Codex all accept tools over the
Model Context Protocol (MCP).

## Decision

1. **Skyarc exposes its desktop tools as one MCP server** in `agent/`,
   speaking stdio. Plan engines load it through their MCP configuration;
   Skyarc's own loop calls the same server.
2. **Every tool handler forwards to the Rust core** over the named pipe
   (ADR 0001). The core asks `crates/gate` for a decision before it acts,
   and returns the result, a "needs confirmation" state, or a refusal with
   a reason the model can read.
3. **Coordinates use the 0–1000 grid** (`skyarc_protocol::GridPoint`) on
   both axes, whatever the screen's size or DPI. The core maps grid points
   to physical pixels.
4. **Tool inputs are validated against JSON Schemas with
   `additionalProperties: false`.** Unknown fields are errors, not ignored.
5. Starting tool set (phase 1): `screenshot`, `ui_tree`, `click`,
   `double_click`, `type_text`, `press_keys`, `scroll`, `move_pointer`,
   `wait`. Each tool's description tells the model what the gate may do.

## Alternatives considered

- **A Skyarc-specific tool protocol per engine.** Full control, but each
  vendor CLI would need its own integration and some cannot load custom
  tools any other way.
- **Let each vendor's built-in computer-use tool act directly.** No common
  safety gate, behaviour differs per vendor, and not all of them have one.
- **Run the gate in the MCP server (TypeScript).** Simpler wiring, but the
  gate would live in the process that talks to the model; keeping it in the
  core means a fault in the agent runtime cannot skip it.

## Consequences

- One set of tools to build, test and document.
- MCP is the boundary the threat model treats as untrusted input
  (`docs/threat-model.md`).
- Confirmation is asynchronous: the tool call waits while the UI asks the
  user, with a timeout that counts as "no".
- Tool names and schemas are a public interface: changes need a changelog
  entry.
