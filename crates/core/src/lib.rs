//! Windows desktop layer for Skyarc.
//!
//! Phase 0 holds only platform-independent logic. Screen capture, UI
//! Automation, `SendInput` and the low-level keyboard hook arrive in phase 1,
//! each behind a trait with a fake for tests.

pub mod kill_switch;

pub use kill_switch::KillSwitch;
