//! A smart page made whole by an agent (`AgentOp::SmartCreate`): the page with
//! `layout: smart` and its code folder, in one commit. Everything is checked
//! before the page exists (`smart::ops::check_new`), the page and files are
//! written under one hold of the write lock, and a failure on the way puts
//! them back, so nothing is ever left half made. Review keeps it as one
//! proposal. The page it is shown in, when the agent names one, is part of the
//! same change (`smart_into.rs`).

use serde_json::{Value, json};

use super::execute::day_of;
use super::review::Preview;
use super::{Change, Kasten};
use crate::agent::{AgentOp, Target};
use crate::diff::unified;
use crate::error::{Error, Result};
use crate::history::Actor;
use crate::ops::{self, Kind, NewNote};
use crate::rollback::Rollback;
use crate::smart::ops::{check_new, write_new};
use crate::smart::{INDEX_FILE, SMART_LAYOUT, is_text_file};
use crate::time::Instant;
use crate::vault::Vault;

/// The files of a create op as the checks take them.
fn pairs(op: &AgentOp) -> Vec<(&str, &[u8])> {
    match op {
        AgentOp::SmartCreate { files, .. } => files
            .iter()
            .map(|f| (f.path.as_str(), f.content.as_bytes()))
            .collect(),
        _ => Vec::new(),
    }
}

/// The project a new smart page goes in: the one named, else (without a parent
/// page, which decides itself) that of the page it is shown in.
fn project_for(op: &AgentOp) -> Option<String> {
    match op {
        AgentOp::SmartCreate {
            project: Some(project),
            ..
        } => Some(project.clone()),
        AgentOp::SmartCreate {
            parent: None,
            into: Some(into),
            ..
        } => super::boards::project_of(into),
        _ => None,
    }
}

impl Kasten {
    /// What no mode lifts for a new smart page: a title, text files only, and
    /// every rule of the write ops for the folder it will hold.
    pub(super) fn smart_create_refusals(&self, op: &AgentOp) -> Result<()> {
        let AgentOp::SmartCreate {
            title,
            files,
            parent,
            into,
            after,
            ..
        } = op
        else {
            return Ok(());
        };
        // Off where the page would be made (its project's key, else the vault's
        // plugin): the agent is told to ask the person.
        let folder = match (project_for(op), parent) {
            (Some(project), None) => Some(crate::project_names::project_folder_in(
                &self.vault,
                &project,
            )?),
            (Some(project), Some(_)) => Some(crate::slug::slugify(&project)),
            (None, Some(parent)) => super::boards::project_of(parent),
            (None, None) => None,
        };
        self.smart_gate_project(folder.as_deref())?;
        match (into, after) {
            (Some(into), after) => {
                self.show_refusals(into, after.as_deref())?;
                // Off where it would be shown: the block would never run there.
                self.smart_gate_page(into)?;
            }
            (None, Some(_)) => {
                return Err(Error::Invalid(
                    "after says where in a page the smart page is shown, so it needs into: that page"
                        .to_owned(),
                ));
            }
            (None, None) => {}
        }
        if title.trim().is_empty() {
            return Err(Error::Invalid("A smart page needs a title".to_owned()));
        }
        // Not as a sub-page held in another smart page's folder: that page's
        // lock has to cover everything in its folder, and a page in it could
        // have no folder of its own.
        if let AgentOp::SmartCreate {
            parent: Some(parent),
            ..
        } = op
            && crate::companions::in_folder(parent)
        {
            return Err(Error::Invalid(format!(
                "{parent} is inside a smart page's folder, so no page can be made under it"
            )));
        }
        for file in files {
            crate::smart::check_path(&file.path)?;
            if !is_text_file(&file.path) {
                return Err(Error::Invalid(format!(
                    "{} is not a text file: agents write html, js, css, json, svg and txt files and smart.yaml; a person adds pictures",
                    file.path
                )));
            }
        }
        check_new(&pairs(op))
    }

    /// What a reviewer sees of a new smart page: how many files, and the page
    /// it shows.
    pub(super) fn smart_create_preview(&self, op: &AgentOp) -> Preview {
        let AgentOp::SmartCreate {
            title,
            files,
            into,
            after,
            ..
        } = op
        else {
            return Preview {
                target: None,
                before: None,
                after: None,
                diff: String::new(),
            };
        };
        let index = files
            .iter()
            .find(|f| f.path == INDEX_FILE)
            .map(|f| f.content.clone());
        let names: Vec<&str> = files.iter().map(|f| f.path.as_str()).collect();
        let target = into.as_ref().map(|into| Target {
            path: into.clone(),
            title: self
                .vault
                .read(into)
                .map_or_else(|_| into.clone(), |note| note.meta.title),
        });
        let shown_in = match (&target, after) {
            (Some(page), Some(after)) => {
                format!(", shown in “{}” after “{}”", page.title, after.trim())
            }
            (Some(page), None) => format!(", shown at the end of “{}”", page.title),
            _ => String::new(),
        };
        let words = format!(
            "Make the smart page “{}”{shown_in} with {} file{}: {}",
            title.trim(),
            files.len(),
            if files.len() == 1 { "" } else { "s" },
            names.join(", ")
        );
        // Every file is shown, index.html first: a reviewer approves the code
        // that will run, not just the page's first screen.
        let mut order: Vec<&crate::agent::SmartNewFile> = files.iter().collect();
        order.sort_by_key(|f| f.path != INDEX_FILE);
        let shown: Vec<String> = order
            .iter()
            .map(|f| unified(&f.path, "", &f.content, 3))
            .collect();
        let diff = format!("{words}\n\n{}", shown.join("\n"));
        Preview {
            target,
            before: None,
            after: index,
            diff,
        }
    }

    /// Makes the page and its folder as `actor`; what the agent is told comes back.
    pub(super) fn smart_create_execute(
        &self,
        actor: &Actor,
        op: &AgentOp,
        now: Instant,
    ) -> Result<Value> {
        let AgentOp::SmartCreate {
            title,
            parent,
            into,
            after,
            ..
        } = op
        else {
            return Err(Error::Invalid(format!("{} is not smart_create", op.name())));
        };
        let files = pairs(op);
        check_new(&files)?;
        let new = NewNote {
            kind: Kind::Page,
            title: title.trim().to_owned(),
            date: day_of(now),
            project: project_for(op),
            parent: parent.clone(),
            template: None,
            icon: None,
        };
        self.apply(actor, "smart_create", false, now.millis, |vault| {
            // Anything that goes wrong on the way puts every file back.
            let mut done = Rollback::default();
            self.make_smart_page(vault, &new, None, &files, now, &mut done)
                .and_then(|mut made| {
                    if let Some(into) = into {
                        // The page as it was filed says how a link finds it.
                        let page = made.paths[0].clone();
                        let note = vault.read(&page)?;
                        self.show_in(vault, &note.meta, (into, after.as_deref()), &mut done)?;
                        if !made.paths.contains(into) {
                            made.paths.push(into.clone());
                        }
                        made.value["into"] = json!(into);
                    }
                    Ok(made)
                })
                .inspect_err(|_| std::mem::take(&mut done).put_back())
        })
    }

    /// The steps of `smart_create_execute`, each noted in `done`. `body` is
    /// the page's text when it has some to start with (a starter's).
    pub(super) fn make_smart_page(
        &self,
        vault: &Vault,
        new: &NewNote,
        body: Option<&str>,
        files: &[(&str, &[u8])],
        now: Instant,
        done: &mut Rollback,
    ) -> Result<Change<Value>> {
        // Making the page may give its parent an id; on a failure the parent
        // goes back to the bytes it had.
        let parent_file = match &new.parent {
            Some(parent) => Some(vault.path_of(parent)?),
            None => None,
        };
        let parent_before = parent_file
            .as_ref()
            .and_then(|file| std::fs::read(file).ok());
        let created = ops::create_note(vault, new, now);
        if let (Some(file), Some(before)) = (&parent_file, parent_before)
            && std::fs::read(file).ok().as_ref() != Some(&before)
        {
            done.replaced(file, before);
        }
        let page = created?.meta.path;
        done.made(&vault.path_of(&page)?);
        let with_layout = ops::set_meta(vault, &page, "layout", Some(SMART_LAYOUT), now)?;
        if let Some(body) = body.filter(|b| !b.is_empty()) {
            ops::save_body(vault, &page, body, &with_layout.hash, now)?;
        }
        let written = write_new(vault, &page, files, done)?;
        let note = vault.read(&page)?;
        let mut paths = vec![page.clone()];
        paths.extend(new.parent.clone());
        paths.extend(self.keep_for_new_with(vault, &note.meta, done)?);
        paths.extend(written.iter().map(|w| w.path.clone()));
        let value = json!({
            "status": "created",
            "page": page,
            "id": note.meta.id,
            "title": note.meta.title,
            "files": written
                .iter()
                .map(|w| json!({ "path": w.rel, "hash": w.hash }))
                .collect::<Vec<_>>(),
        });
        Ok(Change {
            message: format!("create: {}", note.meta.title),
            paths,
            value,
        })
    }
}
