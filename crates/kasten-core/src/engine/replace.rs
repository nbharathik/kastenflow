//! Find and replace across many pages: a page and its sub-pages, a project,
//! a set of pages or the whole vault (`place.rs`). `find_under` and
//! `find_within` only read (`look.rs`): they list the pages with matches,
//! each with the hash of the text they looked at. `replace_under` and
//! `replace_within` take what that preview showed (path, hash and count per
//! page) and, inside the write lock, change every page or none of them: if
//! any page differs from the preview, nothing is written. One commit, so one
//! undo.

mod look;
mod place;

use std::collections::HashSet;
use std::path::PathBuf;

use serde::{Deserialize, Serialize};

use super::{Change, Kasten};
use crate::error::{Error, Result};
use crate::frontmatter::{split, still_readable};
use crate::history::Actor;
use crate::replace::{FindSpec, MatchSample, check_with, replace_in_body};
use crate::rollback::Rollback;
use crate::time::Instant;
use crate::vault::Vault;

use place::Place;
pub use place::ReplaceScope;

/// Pages one replace may change.
pub const MAX_REPLACE_NOTES: usize = 200;
/// Matches one replace may change.
pub const MAX_REPLACEMENTS: usize = 5_000;

/// What the preview showed for a page.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Expected {
    pub path: String,
    /// The hash the preview gave for the page.
    pub hash: String,
    /// How many matches the preview counted in it.
    pub count: usize,
}

/// A replace: every match of `spec` in the pages `expect` lists, all under
/// the page `root` (an id or a path), becomes `with`.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReplaceRequest {
    pub root: String,
    pub spec: FindSpec,
    pub with: String,
    pub expect: Vec<Expected>,
}

/// A replace in a wider place: every match of `spec` in the pages `expect`
/// lists, all in `scope`, becomes `with`.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WideReplace {
    pub scope: ReplaceScope,
    pub spec: FindSpec,
    pub with: String,
    pub expect: Vec<Expected>,
}

/// A page with matches, as the preview shows it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NoteMatches {
    pub path: String,
    pub title: String,
    /// The hash of the page's text, to pass back in `Expected`.
    pub hash: String,
    /// Matches in the page's text (not its frontmatter or title).
    pub count: usize,
    /// The first few matches with the line around them.
    pub samples: Vec<MatchSample>,
    /// The page's title holds the text. Titles are not replaced: renaming
    /// a page rewrites the links to it.
    pub title_hit: bool,
    /// A locked page is never replaced in.
    pub locked: bool,
}

/// What a replace did.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Replaced {
    /// The commit it made, to undo it with; None if the vault keeps no history.
    pub commit: Option<String>,
    /// The pages changed, with how many matches each held.
    pub notes: Vec<(String, usize)>,
    pub total: usize,
}

fn stale() -> Error {
    Error::Invalid(
        "Some pages changed since the preview, so nothing was replaced. Look again.".to_owned(),
    )
}

/// `text` as it goes in a commit message: short.
fn shortened(text: &str) -> String {
    if text.chars().count() <= 40 {
        text.to_owned()
    } else {
        format!("{}…", text.chars().take(40).collect::<String>())
    }
}

/// Either request, as the one replace takes it.
struct Asked<'a> {
    place: Place<'a>,
    spec: &'a FindSpec,
    with: &'a str,
    expect: &'a [Expected],
}

/// What can be refused before any page is read.
fn check_request(req: &Asked<'_>) -> Result<()> {
    req.spec.check()?;
    check_with(req.with)?;
    if req.expect.is_empty() {
        return Err(Error::Invalid(
            "Nothing to replace: look first, then replace what was found".to_owned(),
        ));
    }
    if req.expect.len() > MAX_REPLACE_NOTES {
        return Err(Error::Invalid(format!(
            "At most {MAX_REPLACE_NOTES} pages can be replaced in at once"
        )));
    }
    let total = req
        .expect
        .iter()
        .fold(0usize, |sum, e| sum.saturating_add(e.count));
    if total > MAX_REPLACEMENTS {
        return Err(Error::Invalid(
            "At most 5,000 replacements can be made at once".to_owned(),
        ));
    }
    let mut seen = HashSet::new();
    for e in req.expect {
        if !seen.insert(e.path.as_str()) {
            return Err(Error::Invalid(format!("{} is listed twice", e.path)));
        }
    }
    Ok(())
}

/// A page to change: what it held, what it will hold, and how many matches.
struct Edit {
    path: String,
    file: PathBuf,
    old: String,
    new: String,
    count: usize,
}

/// Says which of the pages the replacement cannot be written in.
fn stopped_by(title: &str, err: Error) -> Error {
    match err {
        Error::Invalid(why) => Error::Invalid(format!("{why}. The page is “{title}”")),
        other => other,
    }
}

/// The page as it will be, or why the replace is refused.
fn plan(vault: &Vault, req: &Asked<'_>, expected: &Expected) -> Result<Edit> {
    let file = vault.path_of(&expected.path)?;
    let note = vault.read(&expected.path).map_err(|_| stale())?;
    if note.hash != expected.hash {
        return Err(stale());
    }
    if note.meta.locked {
        return Err(Error::Invalid(format!(
            "“{}” is locked, so nothing was replaced. Unlock it, or leave it out",
            note.meta.title
        )));
    }
    let parts = split(&note.text);
    let (body, count) = replace_in_body(parts.body, req.spec, req.with)
        .map_err(|err| stopped_by(&note.meta.title, err))?;
    if count != expected.count {
        return Err(stale());
    }
    let new = format!("{}{body}", parts.prefix);
    // The frontmatter is what it was, to the byte.
    let after = split(&new);
    if after.prefix != parts.prefix {
        return Err(Error::Invalid(format!(
            "That would change the frontmatter of {}, so nothing was replaced",
            expected.path
        )));
    }
    still_readable(parts.prefix, after.prefix)?;
    Ok(Edit {
        path: expected.path.clone(),
        file,
        old: note.text,
        new,
        count,
    })
}

/// Writes every page, or, when one cannot be written, puts back those that were.
fn write_all(edits: &[Edit]) -> Result<()> {
    let mut done = Rollback::default();
    for edit in edits {
        let before = Some(edit.old.clone().into_bytes());
        if let Err(err) = done.write(&edit.file, edit.new.as_bytes(), before) {
            done.put_back();
            return Err(err.into());
        }
    }
    Ok(())
}

impl Kasten {
    /// The pages under `root` (the page itself and its sub-pages, all the
    /// way down) whose text, or title, holds the search text, with their
    /// hash and match count, at most `max_notes` of them (ask for one more
    /// than can be shown to know whether there are more). Nothing is
    /// written. The text is searched as written: a phrase broken by
    /// formatting, such as `foo **bar**`, is not found as `foo bar`.
    pub fn find_under(
        &self,
        root: &str,
        spec: &FindSpec,
        max_notes: usize,
    ) -> Result<Vec<NoteMatches>> {
        self.find_at(Place::Under(root), spec, max_notes)
    }

    /// `find_under` for a project, a set of pages or the whole vault.
    pub fn find_within(
        &self,
        scope: &ReplaceScope,
        spec: &FindSpec,
        max_notes: usize,
    ) -> Result<Vec<NoteMatches>> {
        self.find_at(Place::Within(scope), spec, max_notes)
    }

    fn find_at(&self, place: Place<'_>, spec: &FindSpec, most: usize) -> Result<Vec<NoteMatches>> {
        spec.check()?;
        Ok(self.look_among(&self.pages_of(place)?, spec, most))
    }

    /// Replaces the search text in the pages the preview showed, in one
    /// commit. For a person only. Every page must be under `root`, a note
    /// (not the trash or a private folder), not locked, and exactly as the
    /// preview saw it (same hash, same count): otherwise nothing is written
    /// and the person is asked to look again. Only each page's text changes,
    /// never its frontmatter or title.
    pub fn replace_under(
        &self,
        actor: &Actor,
        req: &ReplaceRequest,
        now: Instant,
    ) -> Result<Replaced> {
        let asked = Asked {
            place: Place::Under(&req.root),
            spec: &req.spec,
            with: &req.with,
            expect: &req.expect,
        };
        self.replace_at(actor, "replace_under", &asked, now)
    }

    /// `replace_under` for what `find_within` showed, with the same rules.
    pub fn replace_within(
        &self,
        actor: &Actor,
        req: &WideReplace,
        now: Instant,
    ) -> Result<Replaced> {
        let asked = Asked {
            place: Place::Within(&req.scope),
            spec: &req.spec,
            with: &req.with,
            expect: &req.expect,
        };
        self.replace_at(actor, "replace_within", &asked, now)
    }

    fn replace_at(
        &self,
        actor: &Actor,
        op: &str,
        req: &Asked<'_>,
        now: Instant,
    ) -> Result<Replaced> {
        if actor.is_agent() {
            return Err(Error::Invalid(
                "Find and replace across pages is for a person, not an agent".to_owned(),
            ));
        }
        check_request(req)?;
        let (mut replaced, commit) =
            self.apply_committing(actor, op, false, now.millis, &[], |vault| {
                let inside: HashSet<String> = self.pages_of(req.place)?.into_iter().collect();
                let mut edits = Vec::new();
                for expected in req.expect {
                    // Only plain notes: never the trash or a private folder.
                    vault.path_of(&expected.path)?;
                    if !inside.contains(&expected.path) {
                        return Err(req.place.refuses(&expected.path));
                    }
                    edits.push(plan(vault, req, expected)?);
                }
                // Every new text is worked out. What another program wrote and
                // no commit holds goes in first, so undo gives it back too.
                edits.retain(|edit| edit.new != edit.old);
                if let Some(history) = self.history.get().filter(|_| !edits.is_empty()) {
                    self.commit_external_held(history)?;
                }
                write_all(&edits)?;
                let notes: Vec<(String, usize)> =
                    edits.iter().map(|e| (e.path.clone(), e.count)).collect();
                let pages = match edits.len() {
                    1 => "1 page".to_owned(),
                    n => format!("{n} pages"),
                };
                Ok(Change {
                    message: format!(
                        "replace: “{}” → “{}” in {pages}",
                        shortened(&req.spec.query),
                        shortened(req.with)
                    ),
                    paths: notes.iter().map(|(path, _)| path.clone()).collect(),
                    value: Replaced {
                        commit: None,
                        total: notes.iter().map(|(_, count)| count).sum(),
                        notes,
                    },
                })
            })?;
        replaced.commit = commit;
        Ok(replaced)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn a_write_that_fails_half_way_puts_the_others_back() {
        let dir = std::env::temp_dir().join(format!("kasten-replace-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let olds = ["\u{feff}old one\r\n", "old two", "old three\n"];
        let edits: Vec<Edit> = olds
            .iter()
            .enumerate()
            .map(|(i, old)| Edit {
                path: format!("{i}.md"),
                file: dir.join(format!("{i}.md")),
                old: (*old).to_owned(),
                new: old.replace("old", "new"),
                count: 1,
            })
            .collect();
        for edit in &edits {
            fs::write(&edit.file, &edit.old).unwrap();
        }
        // The last one is a folder by now, which no file can take the place of.
        fs::remove_file(&edits[2].file).unwrap();
        fs::create_dir(&edits[2].file).unwrap();
        fs::write(edits[2].file.join("kept.md"), "kept").unwrap();
        assert!(write_all(&edits).is_err());
        for edit in &edits[..2] {
            assert_eq!(fs::read(&edit.file).unwrap(), edit.old.as_bytes());
        }
        assert_eq!(
            fs::read_to_string(edits[2].file.join("kept.md")).unwrap(),
            "kept"
        );
        // Without it the rest are written.
        write_all(&edits[..2]).unwrap();
        assert_eq!(fs::read_to_string(&edits[1].file).unwrap(), "new two");
        fs::remove_dir_all(&dir).unwrap();
    }
}
