//! What one sync with the backup did, for the window to say.

use serde::Serialize;

use super::Held;

/// The answer of `Kasten::sync`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(tag = "result", rename_all = "camelCase")]
pub enum SyncAnswer {
    /// Not tried, and why. Nothing was changed or sent.
    Held {
        why: Held,
    },
    /// The setting is to ask first, and the backup has changes to take.
    /// Nothing was changed or sent.
    Available,
    Synced(Synced),
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Synced {
    /// Saved changes (commits) that came in from elsewhere, and how many
    /// files they changed here.
    pub brought: usize,
    pub files: usize,
    /// Saved changes that went to the backup.
    pub sent: usize,
    /// Copies of the other computer's versions, where both changed the same
    /// lines.
    pub copies: Vec<String>,
    /// The other computer's settings that clashed, under `.kasten/conflicts/`.
    pub set_aside: Vec<String>,
    /// The settings that came in let agents do more here than before.
    pub agents_freer: bool,
    pub captured: Captured,
}

/// What the phone captured and a sync took in.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
pub struct Captured {
    /// New notes in the inbox.
    pub notes: usize,
    /// Lines added to journal days.
    pub lines: usize,
    /// The history entry that added the lines, for Undo; none when there are
    /// several.
    pub commit: Option<String>,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_answer_says_its_shape_to_the_window() {
        let synced = serde_json::to_value(SyncAnswer::Synced(Synced {
            brought: 2,
            ..Synced::default()
        }))
        .unwrap();
        assert_eq!(synced["result"], "synced");
        assert_eq!(synced["brought"], 2);
        assert_eq!(synced["setAside"], serde_json::json!([]));
        assert_eq!(synced["captured"]["notes"], 0);
        let held = serde_json::to_value(SyncAnswer::Held { why: Held::Manual }).unwrap();
        assert_eq!(
            (&held["result"], &held["why"]),
            (&"held".into(), &"manual".into())
        );
    }
}
