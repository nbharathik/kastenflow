//! Following each file through the commits of a time, oldest first: where it
//! is now, what it was before, who changed it and which to-dos were done.

use std::collections::{BTreeSet, HashMap, HashSet};

use git2::Oid;

use super::ticks::{Todos, ticked};
use crate::error::Result;
use crate::history::{CommitInfo, History, SpanChange, SpanCommit};

/// Ops that rewrite the links in other pages along with what they are about:
/// a page they only touched was not worked on.
const FOLLOWED: [&str; 8] = [
    "rename_note",
    "rename_tag",
    "rename_diagram",
    "move_note",
    "move_diagram",
    "nest_note",
    "convert_note",
    "trash_note",
];

/// Ops that bring files in whole, to-dos done long ago among them.
const BROUGHT: [&str; 7] = [
    "init",
    "import",
    "tour",
    "add_kit",
    "add_templates",
    "duplicate",
    "restore_vault",
];

/// What a file holds: a blob of the history, or text not kept there yet.
#[derive(Debug, Clone, PartialEq)]
pub(super) enum Held {
    Blob(Oid),
    Text(String),
}

/// One to-do done.
pub(super) struct Tick {
    pub text: String,
    pub at: u64,
    pub agent: Option<String>,
    pub commit: Option<String>,
    /// The page itself is the task.
    pub task: bool,
}

/// One file and what was done to it.
pub(super) struct Track {
    /// Where it was when it was first changed, and what it held; None when it was made.
    pub was: Option<(String, Oid)>,
    pub now: Option<Held>,
    /// It was in the history's first commit, which says nothing of when it
    /// was made, and nothing changed it since.
    pub only_root: bool,
    /// The journal page as its day was opened, before anything was written.
    pub opened: Option<Oid>,
    pub at: u64,
    pub commit: Option<String>,
    pub person: bool,
    pub agents: BTreeSet<String>,
    pub ticks: Vec<Tick>,
}

impl Track {
    fn new(was: Option<(String, Oid)>) -> Track {
        Track {
            was,
            now: None,
            only_root: false,
            opened: None,
            at: 0,
            commit: None,
            person: false,
            agents: BTreeSet::new(),
            ticks: Vec::new(),
        }
    }
}

/// Who made a change, and when.
struct By<'a> {
    at: u64,
    commit: Option<&'a CommitInfo>,
    agent: Option<&'a str>,
}

pub(super) struct Tracks<'a> {
    history: &'a History,
    pub files: HashMap<String, Track>,
    /// The to-dos of the text each file was last seen with.
    seen: HashMap<String, (Oid, Todos)>,
}

/// The commits that were taken back in this time, and those that took them
/// back. A change that was undone and done again stands.
fn taken_back(commits: &[SpanCommit]) -> HashSet<String> {
    let known: HashSet<&str> = commits.iter().map(|c| c.info.id.as_str()).collect();
    let mut dead = HashSet::new();
    for commit in commits.iter().rev() {
        if dead.contains(&commit.info.id) {
            continue;
        }
        if let Some(undone) = commit.info.undoes.as_deref()
            && known.contains(undone)
        {
            dead.insert(undone.to_owned());
            dead.insert(commit.info.id.clone());
        }
    }
    dead
}

pub(super) fn is_markdown(path: &str) -> bool {
    crate::note_name::is_note(path)
}

impl<'a> Tracks<'a> {
    pub fn new(history: &'a History) -> Self {
        Tracks {
            history,
            files: HashMap::new(),
            seen: HashMap::new(),
        }
    }

    pub fn follow(&mut self, commits: &[SpanCommit]) -> Result<()> {
        let dead = taken_back(commits);
        for commit in commits.iter().filter(|c| !dead.contains(&c.info.id)) {
            self.commit(commit)?;
        }
        Ok(())
    }

    fn commit(&mut self, commit: &SpanCommit) -> Result<()> {
        let info = &commit.info;
        let op = info.op.as_deref().unwrap_or("");
        // A proposal asks for a change and makes none.
        if op == "propose" {
            return Ok(());
        }
        let follows = FOLLOWED.contains(&op)
            && commit
                .changes
                .iter()
                .any(|c| c.from.is_some() || c.before.is_none() || c.after.is_none());
        let by = By {
            at: info.time,
            commit: Some(info),
            agent: info
                .agent
                .then(|| info.author.strip_prefix("agent:").unwrap_or(&info.author)),
        };
        for change in &commit.changes {
            if !super::counts(&change.path) && !change.from.as_deref().is_some_and(super::counts) {
                continue;
            }
            if follows && change.from.is_none() && change.before.is_some() && change.after.is_some()
            {
                continue;
            }
            if commit.root {
                self.found(change);
            } else {
                self.change(change, op, &by)?;
            }
        }
        Ok(())
    }

    /// A file that was there when the history began.
    fn found(&mut self, change: &SpanChange) {
        if let Some(blob) = change.after {
            let mut track = Track::new(Some((change.path.clone(), blob)));
            track.now = Some(Held::Blob(blob));
            track.only_root = true;
            self.files.insert(change.path.clone(), track);
        }
    }

    fn change(&mut self, change: &SpanChange, op: &str, by: &By) -> Result<()> {
        let from = change.from.as_deref().unwrap_or(&change.path);
        let mut track = self
            .files
            .remove(from)
            .unwrap_or_else(|| Track::new(change.before.map(|blob| (from.to_owned(), blob))));
        if op == "journal" && change.before.is_none() {
            track.opened = change.after;
        }
        // Taken away without going to the trash: it stays known, in case it comes back.
        if let Some(after) = change.after
            && is_markdown(&change.path)
            && change.before != Some(after)
        {
            let brought = change.before.is_none()
                && (BROUGHT.contains(&op) || by.commit.is_some_and(|c| c.copy_of().is_some()));
            let before = match (self.seen.remove(from), change.before) {
                (Some((id, todos)), Some(blob)) if id == blob => todos,
                (_, Some(blob)) => Todos::read(&self.history.blob_text(blob)?),
                _ => Todos::default(),
            };
            let todos = Todos::read(&self.history.blob_text(after)?);
            if !brought {
                tick(&mut track, &before, &todos, by);
            }
            self.seen.insert(change.path.clone(), (after, todos));
        }
        track.now = change.after.map(Held::Blob);
        touched(&mut track, by);
        self.files.insert(change.path.clone(), track);
        Ok(())
    }

    /// Takes in what a person typed that waits for its entry in the history.
    pub fn waiting(&mut self, path: &str, text: String, at: u64) -> Result<()> {
        let by = By {
            at,
            commit: None,
            agent: None,
        };
        let head = self.history.blob_now(path)?;
        let mut track = self
            .files
            .remove(path)
            .unwrap_or_else(|| Track::new(head.map(|blob| (path.to_owned(), blob))));
        if is_markdown(path) {
            let before = match head {
                Some(blob) => Todos::read(&self.history.blob_text(blob)?),
                None => Todos::default(),
            };
            tick(&mut track, &before, &Todos::read(&text), &by);
        }
        track.now = Some(Held::Text(text));
        touched(&mut track, &by);
        self.files.insert(path.to_owned(), track);
        Ok(())
    }

    /// The text a file held.
    pub fn text(&self, held: &Held) -> Result<String> {
        match held {
            Held::Blob(blob) => self.history.blob_text(*blob),
            Held::Text(text) => Ok(text.clone()),
        }
    }
}

fn touched(track: &mut Track, by: &By) {
    track.only_root = false;
    track.at = by.at;
    track.commit = by.commit.map(|c| c.id.clone());
    match by.agent {
        Some(agent) => {
            track.agents.insert(agent.to_owned());
        }
        None => track.person = true,
    }
}

fn tick(track: &mut Track, before: &Todos, after: &Todos, by: &By) {
    let did = ticked(before, after);
    let one = |text: String, task: bool| Tick {
        text,
        at: by.at,
        agent: by.agent.map(str::to_owned),
        commit: by.commit.map(|c| c.id.clone()),
        task,
    };
    for text in did.undone {
        if let Some(at) = track.ticks.iter().rposition(|t| !t.task && t.text == text) {
            track.ticks.remove(at);
        }
    }
    for (was, text) in did.reworded {
        if let Some(tick) = track
            .ticks
            .iter_mut()
            .rev()
            .find(|t| !t.task && t.text == was)
        {
            tick.text = text;
        }
    }
    track
        .ticks
        .extend(did.done.into_iter().map(|t| one(t, false)));
    match did.task {
        Some(true) => track.ticks.push(one(String::new(), true)),
        Some(false) => track.ticks.retain(|t| !t.task),
        None => {}
    }
}
