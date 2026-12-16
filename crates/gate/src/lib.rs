//! The safety gate.
//!
//! Every desktop action passes through [`decide`] before the core performs
//! it, whichever engine (plan CLI, API loop, local model) asked for it. The
//! gate is deliberately conservative: anything that changes state needs the
//! user's confirmation until a phase-1 policy says otherwise.

use skyarc_protocol::GridPoint;

/// A desktop action an engine wants to perform.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Action {
    /// Capture the screen or a window. Read-only.
    Screenshot,
    /// Read the UI Automation tree. Read-only.
    ReadUiTree,
    /// Move the pointer without clicking.
    MovePointer(GridPoint),
    /// Click at a point.
    Click(GridPoint),
    /// Type text into the focused control.
    TypeText(String),
    /// Press a key chord such as `ctrl+s`.
    KeyChord(String),
}

/// What the gate decided about an [`Action`].
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Decision {
    /// Perform the action without asking.
    Allow,
    /// Ask the user first; perform it only after an explicit yes.
    Confirm,
    /// Never perform the action.
    Deny,
}

/// Key chords the gate always refuses: they reach the OS security surface or
/// can end the session without warning.
const DENIED_CHORDS: &[&str] = &["ctrl+alt+delete", "win+l", "alt+f4"];

/// Decides what to do with `action`.
///
/// Phase-0 policy: read-only actions and pointer moves are allowed, chords on
/// the deny list are denied, everything else needs confirmation.
#[must_use]
pub fn decide(action: &Action) -> Decision {
    match action {
        Action::Screenshot | Action::ReadUiTree | Action::MovePointer(_) => Decision::Allow,
        Action::KeyChord(chord) if is_denied_chord(chord) => Decision::Deny,
        Action::Click(_) | Action::TypeText(_) | Action::KeyChord(_) => Decision::Confirm,
    }
}

fn is_denied_chord(chord: &str) -> bool {
    let normalised: String = chord
        .split('+')
        .map(|part| part.trim().to_ascii_lowercase())
        .collect::<Vec<_>>()
        .join("+");
    DENIED_CHORDS.contains(&normalised.as_str())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn point() -> GridPoint {
        GridPoint::new(10, 20).unwrap()
    }

    #[test]
    fn read_only_actions_are_allowed() {
        assert_eq!(decide(&Action::Screenshot), Decision::Allow);
        assert_eq!(decide(&Action::ReadUiTree), Decision::Allow);
        assert_eq!(decide(&Action::MovePointer(point())), Decision::Allow);
    }

    #[test]
    fn state_changing_actions_need_confirmation() {
        assert_eq!(decide(&Action::Click(point())), Decision::Confirm);
        assert_eq!(decide(&Action::TypeText("hello".into())), Decision::Confirm);
        assert_eq!(
            decide(&Action::KeyChord("ctrl+s".into())),
            Decision::Confirm
        );
    }

    #[test]
    fn dangerous_chords_are_denied_in_any_spelling() {
        for chord in ["ctrl+alt+delete", "Ctrl + Alt + Delete", "WIN+L", "alt+F4"] {
            assert_eq!(
                decide(&Action::KeyChord(chord.into())),
                Decision::Deny,
                "{chord}"
            );
        }
    }
}
