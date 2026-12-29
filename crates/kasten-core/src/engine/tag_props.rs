//! A tag's properties changed so that no value is lost: a property or an
//! option given another name is renamed in every note that carries the tag
//! and wherever a view, a formula, a collection, a project's table or a smart
//! page names it, and a property given another type has its values written the
//! way the new type holds them. What cannot be kept is named before anything
//! is written (`plan_tag_properties`), stays in the note as it was, and one
//! commit holds the lot, so one Undo takes it all back.

mod notes;
mod plan;
pub(super) mod schema;

use serde::{Deserialize, Serialize};
use serde_json::Value;

use super::file_edits::FileEdits;
use super::{Change, Kasten};
use crate::error::{Error, Result};
use crate::history::Actor;
use crate::rollback::Rollback;
use crate::tags::{TagSchema, parse_schema};
use crate::time::Instant;

/// A tag's properties as they shall be, and what in them is only a new name.
#[derive(Debug, Clone, Default, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct PropertyChange {
    /// Every property, in order, as `set_tag_properties` takes them.
    pub properties: Vec<Value>,
    pub renamed: Vec<RenamedProperty>,
    pub options: Vec<RenamedOption>,
}

#[derive(Debug, Clone, PartialEq, Deserialize)]
pub struct RenamedProperty {
    pub from: String,
    pub to: String,
}

/// An option of the property called `key` from now on.
#[derive(Debug, Clone, PartialEq, Deserialize)]
pub struct RenamedOption {
    pub key: String,
    pub from: String,
    pub to: String,
}

/// A value that stays as it is because the property cannot hold it.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct KeptValue {
    pub path: String,
    pub title: String,
    pub value: Value,
}

/// An option that goes, and how many notes have it.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct GoneOption {
    pub name: String,
    pub notes: usize,
}

/// What happens to one property.
#[derive(Debug, Clone, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PropertyEffect {
    pub key: String,
    /// Its name until now, when it gets another.
    pub was: Option<String>,
    /// It goes. The notes keep their values.
    pub removed: bool,
    /// Its type until now, when it gets another.
    pub type_was: Option<String>,
    /// The notes that have a value for it.
    pub notes: usize,
    /// The notes whose value is written anew or put under the new name.
    pub changed: usize,
    /// The notes whose value the new type cannot hold, and the first of them.
    pub unfit: usize,
    pub examples: Vec<KeptValue>,
    /// Notes that have another value under the new name already: both stay.
    pub clashes: Vec<String>,
    /// Notes that another of their tags gives a property of the old name:
    /// they keep it there as well.
    pub shared: usize,
    pub gone_options: Vec<GoneOption>,
    pub added_options: Vec<String>,
}

/// What a change of a tag's properties does, before and after it is made.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PropertyReport {
    /// The notes whose files change.
    pub notes: usize,
    pub properties: Vec<PropertyEffect>,
    /// The views and formulas that follow a new name.
    pub views: usize,
    pub formulas: usize,
    /// The collections, the projects (their tables) and the smart pages that do.
    pub collections: Vec<String>,
    pub projects: Vec<String>,
    pub smart_pages: Vec<String>,
    /// The tag as it is afterwards.
    pub schema: TagSchema,
    /// The one commit, for Undo; none for a plan or without history.
    pub commit: Option<String>,
    /// What `undo_kept_change` takes it back by, in a vault without history.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub undo: Option<String>,
}

impl Kasten {
    /// What `set_tag_properties_with` would do, with nothing written.
    pub fn plan_tag_properties(
        &self,
        tag: &str,
        change: &PropertyChange,
    ) -> Result<PropertyReport> {
        let mut edits = FileEdits::default();
        self.work_out_properties(tag, change, &mut edits)
    }

    /// Changes a tag's properties, following new names and types in every
    /// note and file that uses them, as one change.
    pub fn change_tag_properties(
        &self,
        actor: &Actor,
        tag: &str,
        change: &PropertyChange,
        now: Instant,
    ) -> Result<PropertyReport> {
        // It writes in every note of the tag; an agent changes a schema with
        // `update_tag_schema`, which a person reviews.
        if actor.is_agent() {
            return Err(Error::Invalid(
                "A person renames a tag's properties; an agent may propose a new schema".to_owned(),
            ));
        }
        // A note another program wrote a moment ago counts too.
        self.rescan(now.millis)?;
        let (mut report, commit) = self.apply_committing(
            actor,
            "update_tag_schema",
            false,
            now.millis,
            &[],
            |vault| {
                let mut edits = FileEdits::default();
                let mut report = self.work_out_properties(tag, change, &mut edits)?;
                let mut done = Rollback::default();
                if let Err(err) = edits.write(&mut done) {
                    done.put_back();
                    return Err(err);
                }
                let file = vault.file_of(&report.schema.path, &[".yaml"])?;
                if let Ok(yaml) = std::fs::read_to_string(file) {
                    report.schema = parse_schema(&report.schema.path, &yaml)?;
                }
                let paths = edits.paths();
                report.undo = self.keep_change(actor, done, &paths, now);
                Ok(Change {
                    message: message(&report),
                    paths,
                    value: report,
                })
            },
        )?;
        report.commit = commit;
        Ok(report)
    }
}

/// The words of the change in the history.
fn message(report: &PropertyReport) -> String {
    let names: Vec<String> = report
        .properties
        .iter()
        .filter_map(|p| Some(format!("{} → {}", p.was.as_ref()?, p.key)))
        .collect();
    let what = if names.is_empty() {
        String::new()
    } else {
        format!(", {}", names.join(", "))
    };
    let notes = match report.notes {
        0 => String::new(),
        1 => " (1 note)".to_owned(),
        n => format!(" ({n} notes)"),
    };
    format!("properties: #{}{what}{notes}", report.schema.name)
}
