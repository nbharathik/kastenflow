//! A page becomes a project: what happens when a page of the library gets
//! pages inside it. `library/trip.md` goes to `projects/trip/_project.md` and
//! its sub-pages into that folder's `pages/`, in their order. Links, comments,
//! highlights and whiteboards follow, as when a page moves, and the page keeps
//! its text: in the header its kind changes, and it says that a project's home
//! is not shown above that text, so that the page looks as it did.
//!
//! It is one change that one undo takes back. All of it happens or none: a
//! step that fails puts the earlier ones back, and a program that ends
//! half-way leaves what it did to be put back when the vault is next written
//! to (`engine/underway.rs`).
//!
//! A page that would lose something by it stays a page (`stays`), and then
//! nothing is written: one page of the vault is the app's Home, a smart page
//! has a form of its own, and a page kept out of the backup stays out of it.

use std::collections::HashSet;
use std::fs;

use serde_json::{Map, Value};

use super::placing::touched;
use super::project_summaries::is_archived;
use super::{Change, Kasten, Placed};
use crate::error::{Error, Result};
use crate::frontmatter::{Front, join, read_map, set_key, set_key_raw, split, still_readable};
use crate::history::Actor;
use crate::moving::{below, subtree};
use crate::note::{NoteFile, NoteMeta};
use crate::note_name::note_stem;
use crate::ops::{eol_of, folder_of, free_path_besides};
use crate::project_names::free_folder;
use crate::props::{props_of, set_props};
use crate::rollback::Rollback;
use crate::time::Instant;
use crate::vault::Vault;
use crate::veil::KEY as HIDDEN;

/// The op, as the change's commit names it.
pub(super) const OP: &str = "page_to_project";

/// The `layout:` of pages that are more than text: as a project's page they
/// would not be shown in it.
const OWN_FORM: [&str; 2] = [crate::smart::SMART_LAYOUT, "talk"];

/// What the change comes to, worked out with nothing written.
struct Plan {
    /// Every note that moves, the page first.
    moves: Vec<(String, String)>,
    /// What the page's file holds, and its text as a project's page.
    held: Vec<u8>,
    text: String,
}

fn stays(why: &str) -> Error {
    Error::Invalid(format!("This page stays a page: {why}"))
}

impl Kasten {
    /// Makes the page at `path` a project of its own, with its sub-pages in
    /// it, and says where every file went. An error when it stays a page, or
    /// when a step failed: then nothing has changed.
    pub fn page_to_project(&self, path: &str, now: Instant) -> Result<Placed> {
        self.place(&Actor::Human, OP, now.millis, |vault| {
            let notes = self.index().notes()?;
            let plan = self.plan_project_of(vault, &notes, path)?;
            let mut done = Rollback::default();
            let made = self.make_project_of(vault, &notes, plan, &mut done);
            if made.is_err() {
                done.put_back();
            }
            made
        })
    }

    /// Works out the change, or says why the page stays what it is.
    fn plan_project_of(&self, vault: &Vault, notes: &[NoteMeta], path: &str) -> Result<Plan> {
        let page = vault.read(path)?;
        let held = fs::read(vault.path_of(path)?)?;
        may_become(notes, &page)?;
        if std::str::from_utf8(&held).is_err() {
            return Err(stays("its text is in an old encoding"));
        }
        let folder = free_folder(vault, &page.meta.title);
        let along = subtree(notes, &page.meta);
        let mut moves = vec![(path.to_owned(), format!("projects/{folder}/_project.md"))];
        let mut taken = HashSet::new();
        for note in &along[1..] {
            // What lies somewhere else, as a page of another project does, stays there.
            if !note.path.starts_with("library/") || !crate::moving::moves(&note.kind) {
                continue;
            }
            let dir = below(&folder, &note.kind);
            let name = note.path.rsplit('/').next().unwrap_or(&note.path);
            let to = free_path_besides(vault, &dir, note_stem(name).unwrap_or(name), &taken);
            taken.insert(to.clone());
            moves.push((note.path.clone(), to));
        }
        self.same_backup(&moves)?;
        let hidden = self.same_for_ai(&along, &moves)?;
        let text = as_project(&page, &folder, hidden)?;
        Ok(Plan { moves, held, text })
    }

    /// Refuses when a file the ignore lists leave out of History would get
    /// into it where it goes, or one in it would drop out.
    fn same_backup(&self, moves: &[(String, String)]) -> Result<()> {
        let paths: Vec<String> = moves
            .iter()
            .flat_map(|(from, to)| [from.clone(), to.clone()])
            .collect();
        let out: HashSet<String> = self.ignored(&paths)?.into_iter().collect();
        if moves
            .iter()
            .any(|(from, to)| out.contains(from) != out.contains(to))
        {
            return Err(stays("the backup would treat it differently as a project"));
        }
        Ok(())
    }

    /// What the page has to say itself so that it stays hidden from AI, or
    /// shown to it, as it is now: where nothing in its header or the headers
    /// of the pages it is in decides, its folder does, and that is another
    /// one afterwards. Refuses when a sub-page alone would change.
    fn same_for_ai(&self, along: &[NoteMeta], moves: &[(String, String)]) -> Result<Option<bool>> {
        let veil = self.veil();
        let root = &along[0];
        let (was, will) = (veil.hides(&root.path), veil.hides(&moves[0].1));
        let says = (root.hidden_from_ai.is_none() && was != will).then_some(was);
        for (from, to) in &moves[1..] {
            let by_page = along
                .iter()
                .find(|note| &note.path == from)
                .is_some_and(|note| by_header(along, note));
            if !by_page && veil.hides(from) != says.unwrap_or_else(|| veil.hides(to)) {
                return Err(stays(
                    "a page inside it would no longer be hidden from AI, or be hidden",
                ));
            }
        }
        Ok(says)
    }

    /// Makes the change `plan` is, every step noted in `done`.
    fn make_project_of(
        &self,
        vault: &Vault,
        notes: &[NoteMeta],
        plan: Plan,
        done: &mut Rollback,
    ) -> Result<Change<Placed>> {
        let Plan { moves, held, text } = plan;
        let (at, page) = &moves[0];
        if held != text.as_bytes() {
            done.write(&vault.path_of(at)?, text.as_bytes(), Some(held))?;
        }
        for (from, to) in &moves {
            done.rename(&vault.path_of(from)?, &vault.path_of(to)?)?;
        }
        let settled = self.settle_with(vault, notes, &moves, done)?;
        let note = vault.read(page)?;
        let rest = settled
            .boards
            .into_iter()
            .chain(settled.relinked.clone())
            .chain(settled.files);
        Ok(Change {
            message: format!("convert: {} to a project", note.meta.title),
            paths: touched(&moves, rest),
            value: Placed {
                note,
                relinked: settled.relinked,
                not_relinked: settled.skipped,
                commit: None,
                moves,
            },
        })
    }
}

/// Whether `note`, or a page it is in, says itself if it is hidden from AI.
fn by_header(along: &[NoteMeta], note: &NoteMeta) -> bool {
    let mut at = note;
    // A ring of parents, made by hand, ends too.
    for _ in 0..along.len() {
        if at.hidden_from_ai.is_some() {
            return true;
        }
        let holder = at
            .parent
            .as_deref()
            .and_then(|id| along.iter().find(|n| n.id.as_deref() == Some(id)));
        match holder {
            Some(holder) => at = holder,
            None => return false,
        }
    }
    false
}

/// Refuses what stays a page: a note of another kind, a page in a folder of
/// the person's own, one inside another page, and a page that is more than its text.
fn may_become(notes: &[NoteMeta], page: &NoteFile) -> Result<()> {
    let meta = &page.meta;
    if meta.kind != "page" || folder_of(&meta.path) != "library" {
        return Err(stays("only a page of the library becomes a project"));
    }
    let inside = meta.parent.as_deref().is_some_and(|id| {
        notes.iter().any(|n| {
            n.id.as_deref() == Some(id)
                && n.path != meta.path
                && matches!(n.kind.as_str(), "page" | "project")
        })
    });
    if inside {
        return Err(stays("it is inside another page"));
    }
    if meta.props.get("home") == Some(&Value::Bool(true)) {
        return Err(stays("it is Home"));
    }
    // A project that says so is out of sight.
    if is_archived(&meta.props) {
        return Err(stays("its properties say it is archived"));
    }
    let prefix = split(&page.text).prefix;
    let Ok(keys) = read_map(prefix) else {
        return Err(stays("its frontmatter cannot be read"));
    };
    let layout = keys.get("layout").and_then(|value| value.as_str());
    if layout.is_some_and(|layout| OWN_FORM.contains(&layout.trim())) {
        return Err(stays("it has a form of its own"));
    }
    if crate::studio::is_studio_text(&page.text) {
        return Err(stays("its header has a kind of its own"));
    }
    Ok(())
}

/// The page's text as the page of the project in `folder`: the kind it says,
/// the title where only the file's name said it, whether it is hidden from AI
/// where `hidden` has to be said, and no project's home above the text until
/// the person asks for it. Every other byte stays, the time it was last
/// written in too.
fn as_project(page: &NoteFile, folder: &str, hidden: Option<bool>) -> Result<String> {
    let parts = split(&page.text);
    let eol = eol_of(&page.text);
    let front = Front::read(parts.prefix);
    let mut prefix = parts.prefix.to_owned();
    if Front::text(&front.kind).is_some() {
        prefix = set_key(&prefix, "type", Some("project"), eol);
    }
    if Front::text(&front.title).is_none() && page.meta.title != folder {
        prefix = set_key(&prefix, "title", Some(&page.meta.title), eol);
    }
    if let Some(hidden) = hidden {
        prefix = set_key_raw(
            &prefix,
            HIDDEN,
            Some(if hidden { "true" } else { "false" }),
            eol,
        );
    }
    // What the page itself says under that name is the person's.
    if !props_of(&prefix).contains_key("home") {
        let off = Map::from_iter([("home".to_owned(), Value::Bool(false))]);
        prefix = set_props(&prefix, &off, eol)?;
    }
    still_readable(parts.prefix, &prefix)?;
    Ok(join(&prefix, parts.body, eol))
}
