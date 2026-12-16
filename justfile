# Run `just` to list recipes, `just ci` before every hand-over.

set windows-shell := ["powershell.exe", "-NoLogo", "-NoProfile", "-Command"]

default:
    @just --list

# Everything CI runs, in order. Must pass with zero warnings.
ci: fmt-check lint test deny js-ci

# Check Rust formatting without changing files.
fmt-check:
    cargo fmt --all -- --check

# Format Rust and TypeScript in place.
fmt:
    cargo fmt --all
    pnpm exec biome format --write .

# Clippy with every warning treated as an error.
lint:
    cargo clippy --workspace --all-targets --locked -- -D warnings

# Rust tests (nextest) plus doc tests.
test:
    cargo nextest run --workspace --locked --no-tests=warn
    cargo test --workspace --doc --locked

# Licence, advisory, ban and source checks.
deny:
    cargo deny --all-features check

# Biome lint and format check, type check, and tests for the agent runtime.
js-ci:
    pnpm exec biome ci .
    pnpm -r --if-present run typecheck
    pnpm -r --if-present run test
