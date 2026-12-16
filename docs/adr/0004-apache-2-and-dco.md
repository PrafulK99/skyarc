# 0004. Apache-2.0 licence with DCO sign-off

- Status: Proposed
- Date: 2026-12-16
- Deciders: maintainer

## Context

Skyarc is open source and controls people's computers, so users and
companies need to know they can run, change and ship it safely. Contributors
need a light way to show they have the right to submit their code.

## Decision

1. **The project is licensed under Apache-2.0** (`LICENSE`), with a `NOTICE`
   file. Its explicit patent grant and patent-termination clause suit a
   project that may meet patents in desktop automation.
2. **Contributions use the Developer Certificate of Origin**: every commit
   carries a `Signed-off-by` line (`git commit -s`). No contributor licence
   agreement.
3. **Dependencies must carry licences compatible with shipping an
   Apache-2.0 binary.** `deny.toml` lists the allowed licences and
   cargo-deny enforces them in CI.
4. **Third-party code copied into the repository keeps its licence notice**
   and is listed in `NOTICE` (see ADR 0005 for Freefall's MIT code).

## Alternatives considered

- **MIT.** Simpler and widely used, but no patent grant.
- **GPL-3.0 or AGPL-3.0.** Keeps derivatives open, but deters companies
  from adopting or contributing, and complicates bundling with vendor CLIs.
- **A CLA instead of DCO.** Allows relicensing later, but adds legal
  friction for every contributor and needs a signing service.

## Consequences

- Pull requests need a DCO check (to add with the DCO GitHub App or a
  workflow in a later work package).
- Copying code from Apache-2.0-incompatible projects is off the table.
- Contributors keep their copyright; relicensing would need every
  contributor's consent.
