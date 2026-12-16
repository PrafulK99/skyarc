# Contributing to Skyarc

Thanks for helping. Skyarc is pre-alpha, so expect things to move.

## Before you start

- For anything larger than a small fix, open an issue first so we can agree
  on the approach.
- Architecture decisions are recorded in `docs/adr/`. A change that goes
  against one needs a new ADR.

## Development setup

1. Install Rust with rustup. The toolchain in `rust-toolchain.toml` installs
   itself on first build.
2. Install Node.js 22+ and pnpm 10.
3. Install the tools: `cargo install --locked just cargo-deny cargo-nextest`.
4. Run `pnpm install`, then `just ci`.

## Rules for changes

- `just ci` must pass with **zero warnings**.
- Add or update tests with every behaviour change. Code that touches the OS
  goes behind a trait so it can be tested with a fake.
- Explain any new dependency in the pull request: what it does and why the
  standard library or an existing dependency is not enough.
- Update `CHANGELOG.md` under **Unreleased**.
- Never commit credentials, tokens or recordings of a real desktop.

## Commits

- Use [Conventional Commits](https://www.conventionalcommits.org/):
  `feat(gate): …`, `fix(core): …`, `docs: …`, `chore: …`.
- Sign off every commit under the
  [Developer Certificate of Origin](https://developercertificate.org/):

  ```sh
  git commit -s -m "feat(gate): deny clicks on credential fields"
  ```

  The `Signed-off-by` line certifies you wrote the change or have the right to
  submit it under the project's licence.

## Licence

By contributing you agree that your contributions are licensed under the
Apache License 2.0.
