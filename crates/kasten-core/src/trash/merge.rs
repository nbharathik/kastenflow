//! Moving what is in a folder of the trash into a folder that is there
//! already. A folder only the trash has goes whole, one that both have is
//! gone through, and every other file takes its own place. Nothing is ever
//! replaced: where the place is taken, the file goes beside what is there
//! under a free name, or stays in the trash, as the caller says.

use std::collections::{BTreeMap, HashSet};
use std::ffi::{OsStr, OsString};
use std::fs;
use std::path::Path;

use crate::companions::{self, COMMENTS, FOLDER_SUFFIX, HIGHLIGHTS};
use crate::deck::SCRIPTS_SUFFIX;
use crate::diagrams::{EXT as DIAGRAM, SIDECAR_EXT as PICTURE};
use crate::error::Result;
use crate::rollback::Rollback;
use crate::vault::Vault;

/// What becomes of a file whose place is taken.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Taken {
    /// It goes beside what is there, under a free name.
    Beside,
    /// It stays where it is.
    Stays,
}

/// One file or folder of the trash's side: its name, cut into the part it may
/// share with others and the rest.
#[derive(Debug, Clone)]
struct Part {
    name: OsString,
    stem: String,
    tail: String,
    is_dir: bool,
}

impl Part {
    fn new(name: OsString, is_dir: bool) -> Part {
        let (stem, tail) = match name.to_str() {
            Some(name) => cut(name, is_dir),
            // A name that is not text is kept as it is, and numbered at its end.
            None => (name.to_string_lossy().into_owned(), String::new()),
        };
        Part {
            name,
            stem,
            tail,
            is_dir,
        }
    }

    /// The name with a number after the shared part; the name itself for 1.
    fn numbered(&self, number: usize) -> OsString {
        if number == 1 {
            return self.name.clone();
        }
        if self.name.to_str().is_none() {
            let mut name = self.name.clone();
            name.push(format!("-{number}"));
            return name;
        }
        numbered(&self.stem, number, &self.tail)
    }
}

/// The endings that belong to another file of the same name, and that file's.
const OWNERS: [(&str, &str); 5] = [
    (COMMENTS, ".md"),
    (HIGHLIGHTS, ".md"),
    (FOLDER_SUFFIX, ".md"),
    (SCRIPTS_SUFFIX, ".deck"),
    (PICTURE, DIAGRAM),
];

/// The ending of the file that `tail` belongs to, when it is such an ending.
fn owner_of(tail: &str) -> Option<&'static str> {
    OWNERS
        .iter()
        .find(|(own, _)| *own == tail)
        .map(|(_, owner)| *owner)
}

/// `plan.comments.json` is `plan` and `.comments.json`.
fn cut(name: &str, is_dir: bool) -> (String, String) {
    let known = OWNERS
        .iter()
        .map(|(tail, _)| *tail)
        .filter(|tail| [FOLDER_SUFFIX, SCRIPTS_SUFFIX].contains(tail) == is_dir)
        .find(|tail| name.len() > tail.len() && name.ends_with(tail));
    let at = match known {
        Some(tail) => name.len() - tail.len(),
        None if is_dir => name.len(),
        None => name.rfind('.').filter(|at| *at > 0).unwrap_or(name.len()),
    };
    (name[..at].to_owned(), name[at..].to_owned())
}

fn numbered(stem: &str, number: usize, tail: &str) -> OsString {
    if number == 1 {
        format!("{stem}{tail}").into()
    } else {
        format!("{stem}-{number}{tail}").into()
    }
}

/// The parts that keep one name between them (a page with its comments, its
/// highlights and its code, a deck with its scripts, a diagram with its
/// picture), and every other part by itself, in a fixed order.
fn units(parts: Vec<Part>) -> Vec<Vec<Part>> {
    let names: HashSet<OsString> = parts.iter().map(|p| p.name.clone()).collect();
    let mut out: BTreeMap<(String, String), Vec<Part>> = BTreeMap::new();
    for part in parts {
        let owner = owner_of(&part.tail).unwrap_or(&part.tail).to_owned();
        let own = numbered(&part.stem, 1, &owner);
        // The project's page keeps its name whatever its neighbours do, or
        // the folder would still have none.
        let key = if names.contains(&own) && own != *"_project.md" {
            (part.stem.clone(), owner)
        } else {
            (part.name.to_string_lossy().into_owned(), String::new())
        };
        out.entry(key).or_default().push(part);
    }
    out.into_values().collect()
}

/// The endings that have to be free beside the unit's own: a page is never
/// given the name of a stray comments file, which it would take for its own,
/// and a stray one is never given to a page that is there. The same goes for
/// a deck and scripts, and for a diagram and its picture.
fn needs(unit: &[Part], names: &HashSet<OsString>) -> Vec<&'static str> {
    let has = |tail: &str| unit.iter().any(|part| part.tail == tail);
    let keeps_its_name = unit.iter().any(|part| part.name == *"_project.md");
    OWNERS
        .iter()
        .filter_map(|(own, owner)| {
            if has(owner) {
                (!keeps_its_name).then_some(*own)
            } else {
                // Unless its own page is on the way there too.
                let page = numbered(&unit[0].stem, 1, owner);
                (has(own) && !names.contains(&page)).then_some(*owner)
            }
        })
        .collect()
}

fn is_there(path: &Path) -> bool {
    fs::symlink_metadata(path).is_ok()
}

fn is_real_folder(path: &Path) -> bool {
    fs::symlink_metadata(path).is_ok_and(|meta| meta.is_dir())
}

/// What is done before a file or a folder moves, given its vault path at both
/// ends; it notes what it does in the rollback.
pub(crate) type BeforeMove<'a> = &'a dyn Fn(&str, &str, &mut Rollback) -> Result<()>;

/// Moves what is in the folder `from` into the folder `to`, both vault paths,
/// and returns each file's path at both ends. Every move is noted in `done`,
/// so the caller can put them back when a later step fails, or this one does;
/// `before` is asked before each.
pub(crate) fn merge_into(
    vault: &Vault,
    (from, to): (&str, &str),
    taken: Taken,
    before: BeforeMove,
    done: &mut Rollback,
) -> Result<Vec<(String, String)>> {
    let mut out = Vec::new();
    let (source, target) = (vault.tracked_file(from)?, vault.tracked_file(to)?);
    level(
        vault,
        (&source, from),
        (&target, to),
        (taken, before),
        done,
        &mut out,
    )?;
    Ok(out)
}

/// One folder on both sides, each as its place on the disk and its vault path.
fn level(
    vault: &Vault,
    from: (&Path, &str),
    to: (&Path, &str),
    (taken, before): (Taken, BeforeMove),
    done: &mut Rollback,
    out: &mut Vec<(String, String)>,
) -> Result<()> {
    let mut parts = Vec::new();
    for entry in fs::read_dir(from.0)? {
        let entry = entry?;
        parts.push(Part::new(entry.file_name(), entry.file_type()?.is_dir()));
    }
    let names: HashSet<OsString> = parts.iter().map(|p| p.name.clone()).collect();
    let units = match taken {
        Taken::Beside => units(parts),
        // What stays when its place is taken is looked at one by one.
        Taken::Stays => {
            parts.sort_by(|a, b| a.name.cmp(&b.name));
            parts.into_iter().map(|p| vec![p]).collect()
        }
    };
    let shown = |dir: &str, name: &OsStr| format!("{dir}/{}", name.to_string_lossy());
    for unit in units {
        // A folder on both sides is one folder. A page's code or a deck's
        // scripts are not: they go where their own page or deck goes.
        if let [only] = unit.as_slice()
            && only.is_dir
            && (taken == Taken::Stays || only.tail.is_empty())
            && is_real_folder(&to.0.join(&only.name))
        {
            level(
                vault,
                (&from.0.join(&only.name), &shown(from.1, &only.name)),
                (&to.0.join(&only.name), &shown(to.1, &only.name)),
                (taken, before),
                done,
                out,
            )?;
            continue;
        }
        let number = match taken {
            Taken::Stays if is_there(&to.0.join(&unit[0].name)) => continue,
            Taken::Stays => 1,
            Taken::Beside => free_number(to.0, &unit, &names),
        };
        for part in &unit {
            let name = part.numbered(number);
            let (was, now) = (shown(from.1, &part.name), shown(to.1, &name));
            let source = from.0.join(&part.name);
            before(&was, &now, done)?;
            let files = if part.is_dir {
                companions::pairs(vault, &was, &now)
            } else if fs::symlink_metadata(&source).is_ok_and(|meta| meta.is_file()) {
                vec![(was, now)]
            } else {
                Vec::new()
            };
            done.rename(&source, &to.0.join(&name))?;
            out.extend(files);
        }
    }
    Ok(())
}

/// The first number whose names are free for the whole unit in `dir`, and are
/// not the names of others on their way there (`names`).
fn free_number(dir: &Path, unit: &[Part], names: &HashSet<OsString>) -> usize {
    let needs = needs(unit, names);
    let mut number = 1;
    loop {
        let free = unit
            .iter()
            .map(|part| part.numbered(number))
            .chain(
                needs
                    .iter()
                    .map(|tail| numbered(&unit[0].stem, number, tail)),
            )
            .all(|name| !is_there(&dir.join(&name)) && (number == 1 || !names.contains(&name)));
        if free {
            return number;
        }
        number += 1;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    struct Scratch(PathBuf);

    impl Scratch {
        fn new(name: &str, files: &[(&str, &str)]) -> Scratch {
            let dir = std::env::temp_dir().join(format!(
                "kasten-merge-{name}-{}",
                crate::ulid_at(crate::Instant::now().millis)
            ));
            for (path, text) in files {
                let file = dir.join(path);
                fs::create_dir_all(file.parent().unwrap()).unwrap();
                fs::write(file, text).unwrap();
            }
            Scratch(dir)
        }

        /// Every file, as `path=text`.
        fn files(&self) -> Vec<String> {
            let vault = Vault::open(&self.0).unwrap();
            ["in", "out"]
                .iter()
                .flat_map(|dir| companions::members(&vault, dir))
                .map(|path| {
                    let text = fs::read_to_string(self.0.join(&path)).unwrap();
                    format!("{path}={text}")
                })
                .collect()
        }

        fn merge(&self, taken: Taken) -> Vec<(String, String)> {
            let vault = Vault::open(&self.0).unwrap();
            let mut done = Rollback::default();
            // What must be in place before a file moves is asked for in time.
            let before = |from: &str, to: &str, _: &mut Rollback| {
                assert!(self.0.join(from).exists() && !self.0.join(to).exists());
                Ok(())
            };
            merge_into(&vault, ("in", "out"), taken, &before, &mut done).unwrap()
        }
    }

    impl Drop for Scratch {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn each_takes_its_place_or_a_free_name_beside_it() {
        let t = Scratch::new(
            "beside",
            &[
                ("in/_project.md", "p"),
                ("in/_project.smart/a.js", "p"),
                ("in/pages/plan.md", "old"),
                ("in/pages/plan.comments.json", "old"),
                ("in/pages/plan-2.md", "second"),
                ("in/pages/only.md", "only"),
                ("in/pages/stray.comments.json", "stray"),
                ("in/decks/talk.deck", "old"),
                ("in/decks/talk.scripts/a.js", "old"),
                ("in/new/deep/x.txt", "x"),
                ("in/.hidden", "old"),
                ("out/pages/plan.md", "new"),
                ("out/pages/only.highlights.json", "not its own"),
                ("out/pages/stray.md", "another page"),
                ("out/decks/talk.scripts/b.js", "left"),
                ("out/.hidden", "new"),
            ],
        );
        t.merge(Taken::Beside);
        assert_eq!(
            t.files(),
            [
                "out/.hidden=new",
                "out/.hidden-2=old",
                "out/_project.md=p",
                "out/_project.smart/a.js=p",
                "out/decks/talk-2.deck=old",
                "out/decks/talk-2.scripts/a.js=old",
                "out/decks/talk.scripts/b.js=left",
                "out/new/deep/x.txt=x",
                "out/pages/only-2.md=only",
                "out/pages/only.highlights.json=not its own",
                "out/pages/plan-2.md=second",
                "out/pages/plan-3.comments.json=old",
                "out/pages/plan-3.md=old",
                "out/pages/plan.md=new",
                "out/pages/stray-2.comments.json=stray",
                "out/pages/stray.md=another page",
            ]
        );
    }

    #[test]
    fn what_stays_stays_and_the_rest_goes_home() {
        let t = Scratch::new(
            "stays",
            &[
                ("in/a/plan.comments.json", "c"),
                ("in/a/taken.txt", "old"),
                ("in/b/video.mp4", "v"),
                ("out/a/plan.md", "p"),
                ("out/a/taken.txt", "new"),
            ],
        );
        let moves = t.merge(Taken::Stays);
        assert_eq!(moves.len(), 2);
        assert_eq!(
            t.files(),
            [
                "in/a/taken.txt=old",
                "out/a/plan.comments.json=c",
                "out/a/plan.md=p",
                "out/a/taken.txt=new",
                "out/b/video.mp4=v",
            ]
        );
    }
}
