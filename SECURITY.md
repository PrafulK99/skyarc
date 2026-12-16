# Security policy

Skyarc controls a computer's mouse and keyboard, so security reports are
taken seriously.

## Supported versions

Skyarc is pre-alpha. Only the latest commit on `main` receives fixes.

## Reporting a vulnerability

Please **do not open a public issue.** Report privately through GitHub:
**Security → Report a vulnerability** on this repository
(private vulnerability reporting).

Include what you found, how to reproduce it, and the impact you expect. You
should get an acknowledgement within 7 days. We will agree a disclosure date
with you; the default is 90 days or when a fix ships, whichever is sooner.

## In scope

- Ways to make Skyarc act without passing the safety gate, or to bypass a
  confirmation.
- Prompt injection from screen content that leads to an unconfirmed risky
  action.
- The local JSON-RPC pipe being reachable by another user or process it
  should not be.
- Leaks of vendor credentials, API keys or audit-log contents.
- Anything that stops the kill switch (Esc twice) from working.

## Out of scope

- Issues in the vendors' own tools (Claude Code, Antigravity, Codex): report
  those to the vendor.
- Attacks that need an administrator on the same machine.
