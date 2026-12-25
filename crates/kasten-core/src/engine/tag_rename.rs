//! A tag given another name, or made one with a tag there is, in every place
//! that holds it: the notes, the tag's database, collections, projects'
//! tables, the queries of smart pages, what a Studio's page may read, and the
//! links and boards that show the database. `plan_tag_rename` says what would
//! change; the change is one commit, so one Undo takes it all back.
//!
//! The word in a page's text is text and stays, and so does a tag below it
//! (`trip/2026` is a tag of its own).

mod plan;
mod schema;
mod text;

use serde::Serialize;

use super::automations::Followed;
use super::file_edits::FileEdits;
use super::{Change, Kasten};
use crate::error::Result;
use crate::history::Actor;
use crate::rollback::Rollback;
use crate::time::Instant;

/// What giving a tag another name does, before and after it is done.
#[derive(Debug, Clone, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TagRename {
    pub from: String,
    pub to: String,
    /// There is a tag called `to` already: the two become one.
    pub merging: bool,
    /// The notes that carry the tag, and the templates.
    pub notes: usize,
    pub templates: usize,
    /// The pages that link to the tag's database or show it.
    pub pages: usize,
    pub boards: Vec<String>,
    pub collections: Vec<String>,
    /// Projects whose tables name the tag, and the Studios that read it.
    pub projects: Vec<String>,
    pub smart_pages: Vec<String>,
    /// The automations that start with the tag, give it or take it.
    pub automations: Vec<String>,
    /// The tag's own file, when it has one and where it is afterwards.
    pub database: Option<String>,
    /// What the staying tag gets from the other one.
    pub properties: Vec<String>,
    pub views: Vec<String>,
    /// Properties both have with different types: the staying tag's holds, and
    /// the values stay as they are.
    pub differs: Vec<String>,
    /// The one commit, for Undo; none for a plan or without history.
    pub commit: Option<String>,
    /// What `undo_kept_change` takes it back by, in a vault without history.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub undo: Option<String>,
}

/// What happens to the tag's own file besides the edits.
#[derive(Debug)]
enum FileStep {
    None,
    /// It moves, and says the new name.
    Moves {
        from: String,
        to: String,
        before: String,
        after: String,
    },
    /// Its settings are in the other tag's file: it goes to the trash.
    Trashed(String),
}

/// A change worked out, not made.
struct Worked {
    report: TagRename,
    edits: FileEdits,
    step: FileStep,
    followed: Vec<Followed>,
}

impl Kasten {
    /// What `rename_tag` would do, with nothing written.
    pub fn plan_tag_rename(&self, from: &str, to: &str) -> Result<TagRename> {
        self.work_out_tag_rename(from, to).map(|w| w.report)
    }

    /// Gives the tag `from` the name `to` everywhere, or makes it one with the
    /// tag that has the name. An agent's request waits for a person first, and
    /// never writes in a locked note.
    pub fn rename_tag(
        &self,
        actor: &Actor,
        from: &str,
        to: &str,
        now: Instant,
    ) -> Result<TagRename> {
        if actor.is_agent() {
            self.tag_rename_refusals(from, to)?;
        }
        // A note another program wrote a moment ago counts too.
        self.rescan(now.millis)?;
        let (mut report, commit) =
            self.apply_committing(actor, "rename_tag", false, now.millis, &[], |vault| {
                let mut worked = self.work_out_tag_rename(from, to)?;
                let mut done = Rollback::default();
                match self.make_tag_rename(vault, &worked, now, &mut done) {
                    Ok(paths) => {
                        self.note_followed(&worked.followed);
                        worked.report.undo = self.keep_change(actor, done, &paths, now);
                        Ok(Change {
                            message: message(&worked.report),
                            paths,
                            value: worked.report,
                        })
                    }
                    Err(err) => {
                        done.put_back();
                        Err(err)
                    }
                }
            })?;
        report.commit = commit;
        Ok(report)
    }
}

/// The words of the change in the history.
fn message(report: &TagRename) -> String {
    let notes = match report.notes + report.templates {
        1 => "1 note".to_owned(),
        n => format!("{n} notes"),
    };
    let (from, to) = (&report.from, &report.to);
    if report.merging {
        format!("tags: merge #{from} into #{to} ({notes})")
    } else {
        format!("tags: rename #{from} to #{to} ({notes})")
    }
}
