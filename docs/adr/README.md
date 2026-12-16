# Architecture decision records

Each record captures one decision: the context, what was decided, what was
rejected, and what follows from it. Records are never rewritten after they
are accepted; a later record supersedes an earlier one instead.

Copy [`0000-template.md`](0000-template.md) to start a new record, take the
next number, and open it with status **Proposed**. The maintainer changes
the status to **Accepted** when they approve it.

| No.                                         | Title                                                   | Status   |
| ------------------------------------------- | ------------------------------------------------------- | -------- |
| [0001](0001-stack.md)                       | Rust core, TypeScript agent runtime, Tauri 2 UI         | Proposed |
| [0002](0002-vendor-tool-runs-the-loop.md)   | Plan engines: the vendor's own tool runs the agent loop | Proposed |
| [0003](0003-mcp-tool-interface.md)          | MCP is the one tool interface for every engine          | Proposed |
| [0004](0004-apache-2-and-dco.md)            | Apache-2.0 licence with DCO sign-off                    | Proposed |
| [0005](0005-reuse-freefall-safety-rules.md) | Reuse Freefall's safety rules in the gate               | Proposed |
