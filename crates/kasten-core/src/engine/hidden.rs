//! Hidden from AI, at work (`veil` says what is hidden and why): the look an
//! AI has at the vault, the refusal of an agent's change to something hidden,
//! and the person's switch.

use std::collections::{BTreeMap, HashMap};
use std::sync::Arc;

use serde::Serialize;
use serde_json::Value;

use super::{Change, Kasten};
use crate::agent::{AgentOp, Session};
use crate::error::{Error, Result};
use crate::history::{Actor, CommitInfo};
use crate::note::NoteFile;
use crate::time::Instant;
use crate::veil::{KEY, TOLD, Veil, scope};

/// What is hidden from AI, for the app to show.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HiddenFromAi {
    /// The choices people made, by path: a page, a folder (`projects/trip`
    /// for a project's page), a deck or another file.
    pub choices: BTreeMap<String, bool>,
    /// Every page, deck, board and diagram that is hidden, by whatever choice.
    pub paths: Vec<String>,
}

/// What `change` in an op is free text, which may name anything.
const WORDS: [&str; 9] = [
    "markdown", "body", "text", "content", "xml", "title", "label", "reason", "heading",
];

impl Kasten {
    /// What is hidden from AI now.
    pub fn veil(&self) -> Arc<Veil> {
        // Work already done as an AI has its veil.
        if let Some(veil) = scope::veil() {
            return veil;
        }
        Arc::new(scope::lifted(|| self.veil_now()))
    }

    fn places(&self) -> HashMap<String, bool> {
        let agents = self.config().agents.unwrap_or_default();
        agents
            .hidden
            .into_iter()
            // Whatever is not plainly a no hides, as in a page.
            .map(|(path, value)| (path, value != Value::Bool(false)))
            .collect()
    }

    fn veil_now(&self) -> Veil {
        let names = Arc::clone(&self.veiled_names);
        if self.hiding_lost() {
            return Veil::all(names);
        }
        let places = self.places();
        let any = places.values().any(|hidden| *hidden)
            || self.with_index(|index| index.any_hidden()).unwrap_or(true);
        let trashed = self
            .veiled_trash
            .lock()
            .unwrap_or_else(|p| p.into_inner())
            .pages(&self.vault);
        if !any && trashed.is_empty() {
            return Veil::new(&[], &places, &[], names);
        }
        match self.with_index(|index| index.veiled_pages()) {
            Ok(mut pages) => {
                pages.extend(trashed);
                Veil::new(&pages, &places, &self.titled_files(), names)
            }
            // The index does not answer: better nothing for an AI than too much.
            Err(_) => Veil::all(names),
        }
    }

    /// The files that are no notes, with their titles.
    fn titled_files(&self) -> Vec<(String, String)> {
        let decks = self.decks().unwrap_or_default();
        let boards = self.boards().unwrap_or_default();
        let diagrams = self.diagrams().unwrap_or_default();
        let decks = decks.into_iter().map(|d| (d.path, d.title));
        let boards = boards.into_iter().map(|b| (b.path, b.title));
        let diagrams = diagrams.into_iter().map(|d| (d.path, d.title));
        let latex = self.latex_docs().unwrap_or_default();
        let latex = latex.into_iter().map(|d| (d.main_path, d.title));
        let papers = self.sources().unwrap_or_default();
        let papers = papers.into_iter().map(|p| (p.path, p.title));
        decks
            .chain(boards)
            .chain(diagrams)
            .chain(latex)
            .chain(papers)
            .collect()
    }

    /// Runs `work` with the eyes of an AI: files, lists, search and history
    /// leave out what is hidden. Whatever answers an AI goes through here,
    /// and its answer through `Veil::clean`.
    pub fn for_ai<T>(&self, work: impl FnOnce(&Veil) -> T) -> T {
        let veil = self.veil();
        scope::looking(Arc::clone(&veil), || work(&veil))
    }

    /// Runs `work` as the person sees the vault, inside `for_ai`: for what
    /// the engine must know and no answer holds.
    pub(super) fn as_person<T>(&self, work: impl FnOnce() -> T) -> T {
        scope::lifted(work)
    }

    /// Everything hidden from AI and every choice, for the app's marks.
    pub fn hidden_from_ai(&self) -> Result<HiddenFromAi> {
        self.as_person(|| {
            let veil = self.veil_now();
            let pages = self.with_index(|index| index.veiled_pages())?;
            let mut choices: BTreeMap<String, bool> = self.places().into_iter().collect();
            choices.extend(
                pages
                    .iter()
                    .filter_map(|p| Some((p.path.clone(), p.hidden?))),
            );
            let mut paths: Vec<String> = Vec::new();
            if !veil.is_empty() {
                paths = veil.among(pages.iter().map(|p| p.path.as_str()));
                let files = self.titled_files();
                paths.extend(veil.among(files.iter().map(|(path, _)| path.as_str())));
            }
            Ok(HiddenFromAi { choices, paths })
        })
    }

    /// Hides `path` from AI, shows it, or (`None`) leaves it to what it is
    /// in. A page keeps the choice in its frontmatter, and a project's folder
    /// in its page's; anything else in the vault's settings. Only a person
    /// can. Gives the note back when a note was changed.
    pub fn set_hidden_from_ai(
        &self,
        actor: &Actor,
        path: &str,
        hidden: Option<bool>,
        now: Instant,
    ) -> Result<Option<NoteFile>> {
        if actor.is_agent() {
            return Err(Error::Invalid(
                "Only a person can hide something from AI, or show it again".to_owned(),
            ));
        }
        let path = path.trim().trim_matches('/');
        let page = format!("{path}/_project.md");
        let note = match path {
            path if crate::note_name::is_note(path) => Some(path),
            path if path.starts_with("projects/") && self.vault.exists(&page) => {
                Some(page.as_str())
            }
            _ => None,
        };
        if let Some(note) = note {
            let value = hidden.map(|hidden| if hidden { "true" } else { "false" });
            return self.set_meta(actor, note, KEY, value, now).map(Some);
        }
        // Checked by its form: the settings may name a folder or any file of the vault.
        let there = self.vault.tracked_file(path)?;
        if path.starts_with('.') || !there.exists() {
            return Err(Error::NotFound(path.to_owned()));
        }
        let config = self.apply(actor, "hide_from_ai", false, now.millis, |_| {
            let mut config = self.config_to_change()?;
            let mut agents = config.agents.take().unwrap_or_default();
            match hidden {
                Some(hidden) => agents.hidden.insert(path.to_owned(), Value::Bool(hidden)),
                None => agents.hidden.remove(path),
            };
            config.agents = Some(agents);
            Ok(Change {
                message: match hidden {
                    Some(true) => format!("settings: hide {path} from AI"),
                    Some(false) => format!("settings: show {path} to AI"),
                    None => format!("settings: {path} is as hidden as its folder"),
                },
                paths: self.write_config(&config)?,
                value: config,
            })
        })?;
        self.config_now(config);
        Ok(None)
    }

    /// The choice kept in the settings for the file at `from` goes along to
    /// `to`, where it was moved, copied or put back: its own choice never gets
    /// lost by that. Gives the vault paths written.
    pub(super) fn hidden_goes_along(&self, from: &str, to: &str) -> Result<Vec<String>> {
        let from = crate::trash::original_of(from);
        let mut config = self.config_to_change()?;
        let mut agents = config.agents.take().unwrap_or_default();
        let Some(choice) = agents.hidden.get(from).cloned().filter(|_| from != to) else {
            return Ok(Vec::new());
        };
        agents.hidden.insert(to.to_owned(), choice);
        // A copy leaves the first where it is, with its choice.
        if !self.vault.root().join(from).exists() {
            agents.hidden.remove(from);
        }
        config.agents = Some(agents);
        let paths = self.write_config(&config)?;
        self.config_now(config);
        Ok(paths)
    }

    /// Refuses an agent's op that would change, copy, move or name something
    /// hidden from AI. It holds in every mode, and trust does not lift it.
    /// A smart page's own code is not an AI: the person runs it in the app,
    /// and what it reads stays there.
    pub(super) fn refuse_hidden(&self, session: &Session, op: &AgentOp) -> Result<()> {
        let veil = self.veil();
        if veil.is_empty() || self.floor_of(session).is_some() {
            return Ok(());
        }
        let refused = || Err(Error::Invalid(TOLD.to_owned()));
        if op_names_hidden(&veil, op) {
            return refused();
        }
        self.as_person(|| self.touches_hidden(&veil, op))
    }

    /// What an op would change without naming it.
    fn touches_hidden(&self, veil: &Veil, op: &AgentOp) -> Result<()> {
        let part = |what: &str| {
            Err(Error::Invalid(format!(
                "Part of this is hidden from AI, so an agent cannot {what}. Ask the person to do it"
            )))
        };
        match op {
            AgentOp::Batch { ops, .. } => {
                for each in ops {
                    self.touches_hidden(veil, each)?;
                }
            }
            AgentOp::Trash { path, .. } => {
                // A path that is not there is refused with its own words, later.
                let Ok(going) = self.going_with(path) else {
                    return Ok(());
                };
                let folder = going
                    .project
                    .as_ref()
                    .map(|name| format!("projects/{name}/"));
                let inside = |path: &str| folder.as_ref().is_some_and(|f| path.starts_with(f));
                let all = self.hidden_from_ai()?.paths;
                if going.files.iter().any(|p| veil.hides(p)) || all.iter().any(|p| inside(p)) {
                    return part("move it to the trash");
                }
            }
            AgentOp::Move { path, .. } | AgentOp::SetParent { path, .. } => {
                let notes = self.index().notes()?;
                if let Some(root) = notes.iter().find(|n| n.path == *path)
                    && crate::moving::subtree(&notes, root)
                        .iter()
                        .any(|n| veil.hides(&n.path))
                {
                    return part("move it");
                }
            }
            AgentOp::RenameTag { tag, .. } => {
                let tag = tag.trim_start_matches('#');
                let notes = self.index().notes()?;
                if notes.iter().any(|n| {
                    n.tags.iter().any(|t| t.eq_ignore_ascii_case(tag)) && veil.hides(&n.path)
                }) {
                    return part("rename this tag");
                }
            }
            AgentOp::RestoreNote { path } => {
                let hidden = self
                    .read_trashed(path)
                    .is_ok_and(|text| trashed_hidden(&text));
                if hidden {
                    return Err(Error::NotFound(path.clone()));
                }
            }
            AgentOp::JournalAppend { date, project, .. }
            | AgentOp::JournalDay { date, project } => {
                let day = crate::journal_path_in(&self.vault, project.as_deref(), date);
                // A day that is none is refused with its own words, later.
                if day.is_ok_and(|day| veil.hides(&day)) {
                    return part("write in this journal");
                }
            }
            AgentOp::Template { name, .. } => {
                let file = format!("templates/{}.md", crate::slug::slugify(name));
                if veil.hides(&file) {
                    return part("change this template");
                }
            }
            AgentOp::UndoSession { session, .. } => {
                for commit in self.session_commits_left(session)? {
                    let changed = self.commit_changes(&commit)?;
                    if changed.iter().any(|c| self.was_hidden(veil, &c.path)) {
                        return part("undo this session");
                    }
                }
            }
            _ => {}
        }
        Ok(())
    }

    /// Whether a path from history is of something hidden: hidden now, or in the trash with its own choice.
    fn was_hidden(&self, veil: &Veil, path: &str) -> bool {
        veil.hides(path)
            || (path.starts_with(".trash/")
                && self
                    .as_person(|| self.read_trashed(path))
                    .is_ok_and(|text| trashed_hidden(&text)))
    }

    /// Commits as an AI may see them: without those that only changed what is
    /// hidden, and with plain words for one that changed something hidden too.
    pub(super) fn sift_commits(&self, commits: &mut Vec<CommitInfo>) {
        let (Some(veil), Some(history)) = (
            scope::veil().filter(|veil| !veil.is_empty()),
            self.history.get(),
        ) else {
            return;
        };
        commits.retain_mut(|commit| {
            let Ok(paths) = history.changed_paths(&commit.id) else {
                return false;
            };
            let hidden = paths.iter().filter(|p| self.was_hidden(&veil, p)).count();
            if hidden == 0 {
                return true;
            }
            commit.summary = "A change that also touched something hidden from AI".to_owned();
            commit.message.clone_from(&commit.summary);
            commit.label = None;
            hidden < paths.len()
        });
    }
}

/// Whether the text of a trashed file hides it from AI.
pub(super) fn trashed_hidden(text: &str) -> bool {
    crate::veil::own_choice(crate::frontmatter::split(text).prefix) == Some(true)
}

/// Whether an op names something hidden; one that cannot be looked at counts as if it did.
pub(super) fn op_names_hidden(veil: &Veil, op: &AgentOp) -> bool {
    serde_json::to_value(op).map_or(true, |value| names_hidden(veil, "", &value))
}

/// Whether a value of an op, held under `key`, names something hidden.
fn names_hidden(veil: &Veil, key: &str, value: &Value) -> bool {
    match value {
        Value::String(text) if WORDS.contains(&key) => {
            // Free text may say anything; a path alone is still a name.
            text.contains('/') && !text.contains(char::is_whitespace) && veil.names_hidden(text)
        }
        Value::String(text) => {
            veil.names_hidden(text) || key == "project" && veil.hides_project(text)
        }
        Value::Array(items) => items.iter().any(|item| names_hidden(veil, key, item)),
        Value::Object(map) => map
            .iter()
            .any(|(k, v)| veil.names_hidden(k) || names_hidden(veil, k, v)),
        _ => false,
    }
}
