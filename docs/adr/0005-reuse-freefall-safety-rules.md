# 0005. Reuse Freefall's safety rules in the gate

- Status: Proposed
- Date: 2026-12-16
- Deciders: maintainer

## Context

[Freefall](https://github.com/walidboulanouar/freefall) (MIT licence) is an
open-source desktop agent with a mature safety gate. Its rules were reviewed
at commit `49a36d7` (2026-12-16), in `freefall/safety/gate.py` and its Rust
port `clients/brain/gate`, which is checked verdict for verdict against the
Python by a parity test suite. Its rule layer:

- **Deny, always:** typed text that looks like a dangerous shell command.
  Before matching, it undoes shell obfuscation for the check only (quotes
  inside a word: `ba''sh`; a backslash before a letter: `s\udo`; a backslash
  before a line break). On Windows it also checks the raw text for Windows
  shell commands. If the pattern engine errors or hits its backtracking
  limit, it denies (fails closed).
- **Confirm, always, whatever the risk score:**
  - key chords that delete files (Windows: Shift+Delete);
  - chords that close or quit and may lose unsaved work (Alt+F4, Ctrl+F4,
    Ctrl+W, Ctrl+Q), also with confirmations turned off;
  - chords that send (Ctrl+Enter, Alt+S on Windows);
  - multi-line text, because typing a line break presses Return in
    whatever has focus (it counts eleven characters as line breaks,
    including U+2028 and U+2029);
  - characters typed while Ctrl, Alt or Win is held, because each becomes a
    chord (held Ctrl plus typed "w" is Ctrl+W).
- **Allow without a risk check:** navigation, clipboard and view chords
  (Ctrl+L, Ctrl+T, Ctrl+F, Ctrl+C, Ctrl+A, Ctrl+Z, Ctrl+Tab …) and plain
  navigation keys. Space and Return are "focus keys": they press whatever
  has focus, so they get a risk check.
- **Unreadable reports count as the worst case:** if the client's list of
  held keys cannot be parsed, every modifier counts as held.

These rules encode many edge cases Skyarc would otherwise rediscover the
hard way.

## Decision

1. **Skyarc's gate adopts Freefall's rule categories and tables** listed
   above, for Windows first.
2. **We reimplement them in `crates/gate`, in Skyarc's types.** We do not
   depend on Freefall's crates (they are `publish = false` and carry a
   Python-compatibility layer we do not need).
3. **Freefall's test inputs become Skyarc's test vectors.** Each rule lands
   with the matching Freefall cases.
4. **Where we copy tables, patterns or tests, we keep Freefall's MIT
   notice**: a header in the file that holds the copied material, and an
   entry in `NOTICE` with the source commit.
5. **Skyarc-specific changes are recorded as such** in the code and the
   changelog, so the two rule sets can be compared later.

## Alternatives considered

- **Write our own rules from scratch.** No licence bookkeeping, but we would
  miss the edge cases Freefall has already found and tested.
- **Depend on Freefall's gate crate.** Not published, pulls in a Python
  regex compatibility layer, and would tie our policy to their release
  schedule.
- **Rely on each vendor CLI's own permission prompts.** Different on every
  engine and absent for Skyarc's own loop (ADR 0002, ADR 0003).

## Consequences

- The phase-0 gate denies Alt+F4. Under these rules Alt+F4 becomes
  **confirm** (close), and denying is kept for shell text and for chords
  that reach the OS security surface (Ctrl+Alt+Delete, Win+L). The phase-1
  gate work package makes that change with tests.
- Pattern matching on shell text needs a regex engine; that is a new
  dependency, to be justified in the work package that adds it.
- `NOTICE` gains a Freefall entry when the first copied material lands.
