//! Writing a plan, inside the engine's lock. Files are created new, and a
//! journal day already here gets the imported day added under a heading. Only
//! what an earlier import of the same folder wrote, and nobody touched since,
//! is written anew. The paths written go into the import's one commit; an
//! import that fails or is stopped part way is put back, so it can be tried
//! again, and so is one the computer or the app stopped in (`unfinished`).

use std::borrow::Cow;
use std::fs;
use std::path::PathBuf;

use super::again::ledger_text;
use super::pages::joined;
use super::plan::{Bytes, Day, Plan};
use super::unfinished::{self, Coming, Mark};
use super::watch::{ImportStage, Watch};
use crate::error::{Error, Result};
use crate::frontmatter::{set_key, set_key_raw, split, yaml_list};
use crate::note::content_hash;
use crate::rollback::Rollback;
use crate::sources::{Sidecar, sidecar_of};
use crate::time::Instant;
use crate::vault::Vault;

fn stale() -> Error {
    Error::Invalid("The vault changed while the import was being prepared; import again".to_owned())
}

/// The file for any vault path the plan holds, checked as note paths are.
fn file_of(vault: &Vault, path: &str) -> Result<std::path::PathBuf> {
    let ext = path.rsplit_once('.').map_or("", |(_, e)| e);
    vault.file_of(path, &[&format!(".{ext}"), ""])
}

/// One file the import writes, in the order they are written.
struct Step<'a> {
    /// Its vault path.
    path: String,
    file: PathBuf,
    holds: Holds<'a>,
    /// What is there now, for a file that is written over.
    before: Option<Vec<u8>>,
}

enum Holds<'a> {
    Text(Cow<'a, str>),
    Bytes(&'a Bytes),
}

impl Step<'_> {
    /// How the note of what is under way tells it.
    fn coming(&self) -> Result<Coming> {
        let before = self.before.as_ref();
        Ok(Coming {
            path: self.path.clone(),
            mark: match &self.holds {
                Holds::Text(text) => Mark::of(text.as_bytes()),
                Holds::Bytes(from) => Mark::Size(from.size()?),
            },
            before: before.map(|bytes| String::from_utf8_lossy(bytes).into_owned()),
        })
    }
}

pub(crate) fn write(
    vault: &Vault,
    plan: &Plan,
    now: Instant,
    watch: &Watch,
) -> Result<Vec<String>> {
    let steps = steps(vault, plan, now)?;
    // From here on an import that is cut short is taken back at the next start.
    let coming = steps.iter().map(Step::coming).collect::<Result<_>>()?;
    let project = plan.head.as_ref().map_or("", |head| &head.project);
    unfinished::begin(vault, project, coming)?;
    let mut done = Rollback::default();
    let written = write_all(&steps, watch, &mut done);
    if written.is_err() {
        done.put_back();
    }
    written
}

/// Everything to write, checked against the vault as it is now.
fn steps<'a>(vault: &Vault, plan: &'a Plan, now: Instant) -> Result<Vec<Step<'a>>> {
    let head = plan.head.as_ref().ok_or_else(stale)?;
    if vault.root().join(&head.folder).exists() == plan.project_page.is_some() {
        return Err(stale());
    }
    let new = |path: &str, holds: Holds<'a>| -> Result<Step<'a>> {
        let file = file_of(vault, path)?;
        if file.exists() {
            return Err(stale());
        }
        Ok(Step {
            path: path.to_owned(),
            file,
            holds,
            before: None,
        })
    };
    let mut steps = Vec::new();
    let pages = plan.project_page.iter().chain(&plan.report);
    for w in pages.chain(&plan.notes).chain(&plan.boards) {
        let holds = Holds::Text(Cow::Borrowed(&w.text));
        steps.push(match &w.over {
            None => new(&w.path, holds)?,
            Some(hash) => {
                let file = file_of(vault, &w.path)?;
                Step {
                    before: Some(untouched(&file, hash)?),
                    path: w.path.clone(),
                    file,
                    holds,
                }
            }
        });
    }
    for w in &plan.tags {
        if !file_of(vault, &w.path)?.exists() {
            steps.push(new(&w.path, Holds::Text(Cow::Borrowed(&w.text)))?);
        }
    }
    for c in &plan.copies {
        steps.push(new(&c.path, Holds::Bytes(&c.from))?);
    }
    for pdf in plan.pdfs.iter().filter(|p| !p.reuse) {
        steps.push(new(&pdf.path, Holds::Bytes(&pdf.from))?);
        let car = Sidecar::new(&pdf.title).to_text();
        steps.push(new(&sidecar_of(&pdf.path)?, Holds::Text(Cow::Owned(car)))?);
    }
    for day in &plan.days {
        steps.push(day_step(vault, day, &head.project, now, &new)?);
    }
    let text = Holds::Text(Cow::Owned(ledger_text(plan)));
    let file = vault.root().join(&head.ledger);
    steps.push(Step {
        before: match head.ledger_there {
            true => Some(fs::read(&file).map_err(|_| stale())?),
            false => None,
        },
        path: head.ledger.clone(),
        file,
        holds: text,
    });
    Ok(steps)
}

fn day_step<'a>(
    vault: &Vault,
    day: &'a Day,
    project: &str,
    now: Instant,
    new: &dyn Fn(&str, Holds<'a>) -> Result<Step<'a>>,
) -> Result<Step<'a>> {
    let path = crate::journal_path::journal_path(None, &day.date)?;
    if day.over.is_none() && !day.exists {
        return new(&path, Holds::Text(Cow::Borrowed(&day.text)));
    }
    let file = vault.path_of(&path)?;
    let (before, text) = match &day.over {
        Some(hash) => (untouched(&file, hash)?, Cow::Borrowed(day.text.as_str())),
        None => {
            let current = vault.read(&path)?;
            let text = added(&current.text, &current.meta.tags, day, project, now);
            (fs::read(&file)?, Cow::Owned(text))
        }
    };
    Ok(Step {
        path,
        file,
        holds: Holds::Text(text),
        before: Some(before),
    })
}

/// What `file` holds, when it is what `hash` says.
fn untouched(file: &std::path::Path, hash: &str) -> Result<Vec<u8>> {
    let before = fs::read(file).map_err(|_| stale())?;
    if content_hash(&String::from_utf8_lossy(&before)) == hash {
        Ok(before)
    } else {
        Err(stale())
    }
}

fn write_all(steps: &[Step], watch: &Watch, done: &mut Rollback) -> Result<Vec<String>> {
    let total = steps.len();
    for (i, step) in steps.iter().enumerate() {
        watch.step(ImportStage::Writing, i, total)?;
        let bytes = match &step.holds {
            Holds::Text(text) => Cow::Borrowed(text.as_bytes()),
            Holds::Bytes(from) => Cow::Owned(from.read()?),
        };
        match &step.before {
            Some(before) => done.write(&step.file, &bytes, Some(before.clone()))?,
            None => done
                .create(&step.file, &bytes)
                .map_err(|err| match err.kind() {
                    std::io::ErrorKind::AlreadyExists => stale(),
                    _ => err.into(),
                })?,
        }
    }
    watch.step(ImportStage::Saving, total, total)?;
    Ok(steps.iter().map(|step| step.path.clone()).collect())
}

/// A day already here, with the imported day's text added under a heading
/// and its tags joined to the day's. A skill's tag is not: the day is the
/// person's own, and words from outside never make it instruct an assistant.
fn added(text: &str, tags: &[String], day: &Day, project: &str, now: Instant) -> String {
    let eol = if text.contains("\r\n") { "\r\n" } else { "\n" };
    let parts = split(text);
    let mut prefix = parts.prefix.to_owned();
    let mut all: Vec<String> = tags.to_vec();
    let from_outside = |tag: &&String| !crate::skills::is_under_skill(tag);
    let more: Vec<String> = day.tags.iter().filter(from_outside).cloned().collect();
    all = joined(all, &more);
    if all.len() > tags.len() {
        prefix = set_key_raw(&prefix, "tags", Some(&yaml_list(&all)), eol);
    }
    prefix = set_key(&prefix, "updated", Some(&now.stamp()), eol);
    let mut body = parts.body.to_owned();
    if !body.is_empty() && !body.ends_with('\n') {
        body.push_str(eol);
    }
    if !body.trim().is_empty() {
        body.push_str(eol);
    }
    body.push_str(&format!("## From {project}{eol}{eol}"));
    body.push_str(&day.text.replace("\r\n", "\n").replace('\n', eol));
    format!("{prefix}{body}")
}
