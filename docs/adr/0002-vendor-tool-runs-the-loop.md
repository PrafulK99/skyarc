# 0002. Plan engines: the vendor's own tool runs the agent loop

- Status: Proposed (depends on the P0.8 latency spike and the P0.9 vendor
  emails)
- Date: 2026-12-16
- Deciders: maintainer

## Context

Users want Skyarc to run on the AI plans they already pay for: Claude,
Google Antigravity and ChatGPT. Each vendor ships a command-line agent that
the user signs in to with that plan. Their terms differ:

- **Anthropic** allows an end user to sign in to the unmodified Claude Code
  binary. It does not allow third parties to offer Claude.ai login or to
  route requests through Free, Pro, Max or Ultra plan credentials on behalf
  of their users. A third-party app starting `claude -p` on the user's own
  machine is not explicitly addressed.
- **Google** Antigravity's terms allow using its CLI from other software, but
  forbid using its OAuth tokens in third-party software, using it as a raw
  model proxy for an external agent loop, and pooling accounts.
- **OpenAI** Codex offers an app-server mode for embedding.

Reading a vendor's stored tokens and calling its model API directly would
break all three sets of terms and expose the user's account.

## Decision

1. For plan engines, **Skyarc starts the vendor's unmodified CLI as a child
   process and lets it run the agent loop.** The CLI calls Skyarc's desktop
   tools over MCP (ADR 0003). Skyarc gives the task and streams the output.
   - Claude: `claude -p --output-format stream-json --mcp-config <file>`.
     Never `--bare`, which ignores the subscription.
   - Antigravity: `agy acp` (Agent Client Protocol), or `agy -p`.
   - ChatGPT: `codex app-server --stdio`.
2. **API-key and local (Ollama) engines run Skyarc's own loop** in
   `agent/`, with the same MCP tools.
3. Hard rules for plan engines:
   - Never read, copy or log vendor credential files or stores
     (`~/.claude/`, `~/.codex/`, `~/.gemini/`, Antigravity's store,
     Windows Credential Manager entries).
   - Never modify, patch or wrap the vendor binaries.
   - One user, one account, on their own machine. No pooling, no shared
     accounts, no server-side relay.
   - The user signs in through the vendor's own flow; Skyarc only checks
     whether the CLI reports a signed-in state.
4. **The safety gate stays in Skyarc's tools**, not in the vendor's
   permission system, so every engine gets the same protection.

## Alternatives considered

- **Use the vendor's tokens to call its model API from Skyarc's own loop.**
  Fastest and simplest, and forbidden by the vendors' terms. Rejected.
- **API keys only.** Clearly allowed, but most users do not have API keys
  and would pay twice.
- **Ship one vendor only.** Simpler, but ties the product to one vendor's
  terms and limits.

## Consequences

- Each vendor CLI's own agent loop decides how to use the tools, so quality
  and speed vary by engine. The P0.8 spike measures one step's latency;
  gate G0 needs a simple step under 5 seconds.
- Plan usage limits apply as the vendor sets them.
- Vendor CLIs change often. Each adapter needs a contract test against the
  installed version and a clear error when the CLI is missing or signed out.
- Anthropic's position on a third-party app starting `claude -p` must be
  confirmed in writing (P0.9) before the Claude plan engine ships.
