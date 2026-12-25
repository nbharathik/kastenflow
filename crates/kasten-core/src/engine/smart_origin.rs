//! Whether the code of a smart page was written on this computer, for the app's
//! question before it runs. The history's authors cannot answer that (anybody
//! who may push can write a person's name), so it is asked of git's own record
//! of what was made here (`history/made_here.rs`), and of the op each entry
//! names: a write of the page's code counts, while an import, a copy, a rename
//! or an undo can carry code here that somebody else wrote.

use super::Kasten;
use crate::smart::sidecar_dir;

/// An agent's ops that write a page's code as it was made here.
const WRITES: [&str; 7] = [
    "smart_write",
    "smart_delete",
    "smart_manifest",
    "smart_setting",
    "smart_create",
    "smart_turn_into",
    "smart_restore_version",
];
/// How the entries of a person's writes begin, which name no op: typing and a page's settings, a new page, a file of
/// the page thrown away, an earlier version put back.
const BY_A_PERSON: [&str; 4] = ["edit: ", "create: ", "trash: ", "restore: the code of "];
/// More entries than this for one page are not looked through: it is asked about.
const MOST: usize = 2_000;

impl Kasten {
    /// The newest entry of the history, by its id.
    pub fn newest_entry(&self) -> Option<String> {
        self.history.get().and_then(|history| history.head())
    }

    /// Whether every change to the code of the page at `page` was written here,
    /// through KastenFlow, by a person or an agent: all of them, or only those
    /// that came after `since` (an entry at which the code was known to be fine).
    /// Files written past KastenFlow count when `outside` is true. False when
    /// that cannot be told: no history, code that is in no entry yet, or a
    /// history that is here in part.
    pub fn smart_code_made_here(&self, page: &str, since: Option<&str>, outside: bool) -> bool {
        let (Some(history), Some(folder)) = (self.history.get(), sidecar_dir(page)) else {
            return false;
        };
        let inside = format!("{folder}/");
        // What is in the folder now has to be what the entries say it is.
        if !history.dirty().is_ok_and(|paths| {
            paths
                .iter()
                .all(|p| *p != folder && !p.starts_with(&inside))
        }) {
            return false;
        }
        let Ok(entries) = history.log(Some(&folder), MOST) else {
            return false;
        };
        if entries.is_empty() || entries.len() >= MOST || (since.is_none() && history.in_part()) {
            return false;
        }
        let here = history.made_here();
        entries.iter().all(|entry| {
            let written = entry.copy_of().is_none()
                && match entry.op.as_deref() {
                    Some(op) => WRITES.contains(&op),
                    None => {
                        !entry.agent && BY_A_PERSON.iter().any(|by| entry.summary.starts_with(by))
                    }
                };
            let written = written || (outside && entry.summary.starts_with("external:"));
            (written && here.contains(&entry.id))
                || since.is_some_and(|since| history.holds(since, &entry.id))
        })
    }
}
