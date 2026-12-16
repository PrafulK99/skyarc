//! The kill switch: pressing Esc twice in quick succession stops the agent.
//!
//! This module is the pure state machine. The low-level keyboard hook that
//! feeds it real key presses arrives in phase 1.

use std::time::{Duration, Instant};

/// Two Esc presses closer together than this trip the switch.
pub const DOUBLE_PRESS_WINDOW: Duration = Duration::from_millis(500);

/// Detects a double Esc press.
///
/// Once tripped it stays tripped until [`KillSwitch::reset`] is called, so a
/// late check never misses a stop request.
#[derive(Debug, Default)]
pub struct KillSwitch {
    last_esc: Option<Instant>,
    tripped: bool,
}

impl KillSwitch {
    /// Creates a switch that has not been tripped.
    #[must_use]
    pub fn new() -> Self {
        Self::default()
    }

    /// Records an Esc key press at time `at`. Returns `true` if this press
    /// tripped the switch.
    pub fn on_escape(&mut self, at: Instant) -> bool {
        let is_double = self
            .last_esc
            .is_some_and(|prev| at.saturating_duration_since(prev) <= DOUBLE_PRESS_WINDOW);
        if is_double {
            self.tripped = true;
            self.last_esc = None;
        } else {
            self.last_esc = Some(at);
        }
        is_double
    }

    /// Records any other key press, which breaks an Esc pair.
    pub fn on_other_key(&mut self) {
        self.last_esc = None;
    }

    /// Whether the switch has been tripped since the last reset.
    #[must_use]
    pub fn is_tripped(&self) -> bool {
        self.tripped
    }

    /// Re-arms the switch after the user has resumed.
    pub fn reset(&mut self) {
        self.tripped = false;
        self.last_esc = None;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn single_press_does_not_trip() {
        let mut ks = KillSwitch::new();
        assert!(!ks.on_escape(Instant::now()));
        assert!(!ks.is_tripped());
    }

    #[test]
    fn two_presses_inside_window_trip() {
        let mut ks = KillSwitch::new();
        let t0 = Instant::now();
        ks.on_escape(t0);
        assert!(ks.on_escape(t0 + Duration::from_millis(300)));
        assert!(ks.is_tripped());
    }

    #[test]
    fn press_exactly_at_window_edge_trips() {
        let mut ks = KillSwitch::new();
        let t0 = Instant::now();
        ks.on_escape(t0);
        assert!(ks.on_escape(t0 + DOUBLE_PRESS_WINDOW));
    }

    #[test]
    fn two_presses_too_far_apart_do_not_trip() {
        let mut ks = KillSwitch::new();
        let t0 = Instant::now();
        ks.on_escape(t0);
        assert!(!ks.on_escape(t0 + Duration::from_millis(501)));
        assert!(!ks.is_tripped());
    }

    #[test]
    fn other_key_between_presses_breaks_the_pair() {
        let mut ks = KillSwitch::new();
        let t0 = Instant::now();
        ks.on_escape(t0);
        ks.on_other_key();
        assert!(!ks.on_escape(t0 + Duration::from_millis(100)));
    }

    #[test]
    fn stays_tripped_until_reset() {
        let mut ks = KillSwitch::new();
        let t0 = Instant::now();
        ks.on_escape(t0);
        ks.on_escape(t0 + Duration::from_millis(100));
        ks.on_other_key();
        assert!(ks.is_tripped());
        ks.reset();
        assert!(!ks.is_tripped());
    }

    #[test]
    fn third_press_after_trip_starts_a_new_pair() {
        let mut ks = KillSwitch::new();
        let t0 = Instant::now();
        ks.on_escape(t0);
        ks.on_escape(t0 + Duration::from_millis(100));
        ks.reset();
        assert!(!ks.on_escape(t0 + Duration::from_millis(200)));
    }
}
