//! Parts of the history that were damaged where they lie: a power cut or a
//! sync app leaves an object empty or cut short, and git then refuses every
//! later entry, since each one names all that did not change. What the vault
//! still holds is written again: a file's version from the file, a folder's
//! list from git's own list of files. The damaged object is kept beside it.

use std::cell::RefCell;
use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::path::Path;
use std::time::{Duration, Instant, SystemTime};

use git2::{Index, IndexEntry, IndexTime, ObjectType, Odb, Oid, Repository};

use super::adding::GITLINK;
use super::damage::listed;
use super::loose::may_read;
use super::{History, loose, open_here};
use crate::error::{Error, Result};
use crate::lock::WriteLock;

/// How long to go without another look when entries go on failing: over
/// something else (a full disk), or over what cannot be put right.
const LOOK_AGAIN: Duration = Duration::from_secs(10 * 60);

/// What git's list had for a path before a step changed it: the file's mode
/// and its version, or nothing.
pub(super) type Before = (String, Option<(u32, Oid)>);

/// What `heal` came across.
struct Healed {
    mended: BTreeSet<String>,
    lost: BTreeSet<String>,
}

/// The damaged objects among those looked at, with the paths that name them.
#[derive(Default)]
struct Bad(BTreeMap<Oid, (Option<ObjectType>, BTreeSet<String>)>);

impl Bad {
    fn add(&mut self, id: Oid, kind: ObjectType, path: &str) {
        let found = self.0.entry(id).or_insert((Some(kind), BTreeSet::new()));
        found.1.insert(if path.is_empty() {
            "the list of its folders".to_owned()
        } else {
            path.to_owned()
        });
    }

    fn paths(&self) -> BTreeSet<String> {
        self.0.values().flat_map(|(_, p)| p).cloned().collect()
    }
}

/// Whether an object can be read: `fully` to its last byte, or only what git
/// asks before it names the object in an entry.
fn reads(root: &Path, odb: &Odb<'_>, id: Oid, fully: bool) -> bool {
    if fully {
        may_read(&root.join(".git/objects"), id).is_ok() && odb.read(id).is_ok()
    } else {
        odb.read_header(id).is_ok()
    }
}

/// The damaged folders and files of a commit.
fn in_commit(
    repo: &Repository,
    root: &Path,
    odb: &Odb<'_>,
    id: Oid,
    fully: bool,
    bad: &mut Bad,
) -> Result<()> {
    let objects = root.join(".git/objects");
    may_read(&objects, id)?;
    let mut folders = vec![(String::new(), repo.find_commit(id)?.tree_id())];
    while let Some((path, id)) = folders.pop() {
        let read = may_read(&objects, id).and_then(|()| Ok(repo.find_tree(id)?));
        let Ok(tree) = read else {
            bad.add(id, ObjectType::Tree, &path);
            continue;
        };
        for entry in &tree {
            let name = String::from_utf8_lossy(entry.name_bytes()).into_owned();
            let path = if path.is_empty() {
                name
            } else {
                format!("{path}/{name}")
            };
            match entry.kind() {
                Some(ObjectType::Tree) => folders.push((path, entry.id())),
                Some(ObjectType::Blob) if !reads(root, odb, entry.id(), fully) => {
                    bad.add(entry.id(), ObjectType::Blob, &path);
                }
                _ => {}
            }
        }
    }
    Ok(())
}

/// An error when git would wait for ever for a list of folders of the newest
/// entry, all of which it reads to tell what changed.
pub(super) fn folders_read(repo: &Repository) -> Result<()> {
    let objects = repo.path().join("objects");
    let Some(newest) = super::mend::newest_id(repo)? else {
        return Ok(());
    };
    let mut folders = vec![repo.find_commit(newest)?.tree_id()];
    while let Some(id) = folders.pop() {
        may_read(&objects, id)?;
        let tree = repo.find_tree(id)?;
        let below = tree.iter().filter(|e| e.kind() == Some(ObjectType::Tree));
        folders.extend(below.map(|entry| entry.id()));
    }
    Ok(())
}

/// Whether the commit is there with every folder and file it names.
pub(super) fn whole(repo: &Repository, root: &Path, id: Oid) -> bool {
    let mut bad = Bad::default();
    repo.odb()
        .map_err(Error::from)
        .and_then(|odb| in_commit(repo, root, &odb, id, false, &mut bad))
        .is_ok_and(|()| bad.0.is_empty())
}

/// What is damaged among the objects the next entry stands on: all the newest
/// one names, what git's list has and had, and the versions `asked` hold now.
fn damaged(
    repo: &Repository,
    root: &Path,
    index: &Index,
    was: &[Before],
    asked: &[String],
    fully: bool,
) -> Result<Bad> {
    let odb = repo.odb()?;
    let mut bad = Bad::default();
    if let Some(newest) = super::mend::newest_id(repo)? {
        in_commit(repo, root, &odb, newest, fully, &mut bad)?;
    }
    for entry in index.iter().filter(|entry| entry.mode != GITLINK) {
        if !reads(root, &odb, entry.id, fully) {
            bad.add(
                entry.id,
                ObjectType::Blob,
                &String::from_utf8_lossy(&entry.path),
            );
        }
    }
    for (path, held) in was {
        if let Some((mode, id)) = held
            && *mode != GITLINK
            && !reads(root, &odb, *id, fully)
        {
            bad.add(*id, ObjectType::Blob, path);
        }
    }
    for path in asked {
        if let Ok(bytes) = fs::read(root.join(path))
            && let Ok(id) = Oid::hash_object(ObjectType::Blob, &bytes)
            && odb.exists(id)
            && !reads(root, &odb, id, fully)
        {
            bad.add(id, ObjectType::Blob, path);
        }
    }
    Ok(bad)
}

/// Sets aside what cannot be read of a commit that is left behind, so that
/// the entry made in its place can write the same again.
pub(super) fn set_commit_aside(repo: &Repository, root: &Path, id: Oid) -> Result<()> {
    let mut bad = Bad::default();
    if may_read(&root.join(".git/objects"), id).is_err() || repo.find_commit(id).is_err() {
        return loose::set_aside(root, id);
    }
    in_commit(repo, root, &repo.odb()?, id, true, &mut bad)?;
    bad.0.keys().try_for_each(|id| loose::set_aside(root, *id))
}

/// Writes the lists of folders again as git's own list of files tells them,
/// with `was` in place of what the step under way made of those paths.
fn write_folders(repo: &Repository, index: &Index, was: &[Before]) -> Result<()> {
    let mut list = Index::new()?;
    for entry in index.iter() {
        if !was.iter().any(|(path, _)| path.as_bytes() == entry.path) {
            list.add(&entry)?;
        }
    }
    for (path, held) in was {
        let Some((mode, id)) = *held else { continue };
        list.add(&IndexEntry {
            ctime: IndexTime::new(0, 0),
            mtime: IndexTime::new(0, 0),
            dev: 0,
            ino: 0,
            mode,
            uid: 0,
            gid: 0,
            file_size: 0,
            id,
            flags: 0,
            flags_extended: 0,
            path: path.clone().into_bytes(),
        })?;
    }
    list.write_tree_to(repo)?;
    Ok(())
}

/// Writes again what is damaged and can be made again. A file whose version
/// is lost goes on with what it holds now. None when nothing is damaged. For
/// the holder of the vault's write lock.
fn heal(root: &Path, was: &[Before], asked: &[String]) -> Result<Option<Healed>> {
    let repo = open_here(root)?;
    let mut index = repo.index()?;
    index.read(true)?;
    let mut fully = false;
    let mut bad = damaged(&repo, root, &index, was, asked, fully)?;
    if bad.0.is_empty() {
        fully = true;
        bad = damaged(&repo, root, &index, was, asked, fully)?;
    }
    if bad.0.is_empty() {
        return Ok(None);
    }
    // The next entry may stand on any other of them too.
    for id in loose::all_cut_short(root, true) {
        loose::set_aside(root, id)?;
    }
    let odb = repo.odb()?;
    for (id, (kind, paths)) in &bad.0 {
        loose::set_aside(root, *id)?;
        if *kind != Some(ObjectType::Blob) {
            continue;
        }
        for path in paths {
            if let Ok(bytes) = fs::read(root.join(path))
                && Oid::hash_object(ObjectType::Blob, &bytes).is_ok_and(|held| held == *id)
            {
                odb.write(ObjectType::Blob, &bytes)?;
                break;
            }
        }
    }
    // Stops at a version that is lost; the look below finds what is missing.
    let _ = write_folders(&repo, &index, was);

    let repo = open_here(root)?;
    let left = damaged(&repo, root, &index, was, asked, fully)?;
    let mut changed = false;
    let entries: Vec<IndexEntry> = index.iter().collect();
    for entry in entries
        .iter()
        .filter(|entry| left.0.contains_key(&entry.id))
    {
        let path = String::from_utf8_lossy(&entry.path).into_owned();
        let rel = Path::new(&path);
        if let Err(err) = index.add_path(rel) {
            if root.join(rel).is_file() {
                // Damaged where nothing can be written beside it, as in a
                // pack. The page is there and must not be taken for deleted.
                return Err(err.into());
            }
            index.remove_path(rel)?;
        }
        changed = true;
    }
    if changed {
        index.write()?;
    }
    let lost = left.paths();
    Ok(Some(Healed {
        mended: bad.paths().difference(&lost).cloned().collect(),
        lost,
    }))
}

/// Writes the newest entry's list of folders again, if git's list of files
/// can tell it. The one who calls looks whether that worked.
pub(super) fn write_newest_again(root: &Path) {
    let _ = heal(root, &[], &[]);
}

impl History {
    /// Runs `step`, which makes an entry. When it fails over a damaged part
    /// of the history, that is put right and the step runs once more. `was`
    /// is filled by the step before it changes git's list.
    pub(super) fn mending<T>(
        &self,
        was: &RefCell<Vec<Before>>,
        asked: &[String],
        step: impl Fn() -> Result<T>,
    ) -> Result<T> {
        let why = match step() {
            Err(Error::Git(why)) => why,
            Err(err) => return Err(err),
            Ok(done) => {
                self.goes_on();
                self.note_lost(&was.borrow());
                return Ok(done);
            }
        };
        if !self.put_right(&was.borrow(), asked)? {
            return Err(Error::Git(why));
        }
        step().inspect(|_| self.goes_on()).inspect_err(|err| {
            if let Error::Git(why) = err {
                self.is_stuck(why);
            }
        })
    }

    /// Notes which of the versions an entry took the place of cannot be read:
    /// the entry does not need them, so nothing else would tell.
    fn note_lost(&self, was: &[Before]) {
        let repo = self.repo();
        let Ok(odb) = repo.odb() else { return };
        for (path, held) in was {
            if let Some((mode, id)) = held
                && *mode != GITLINK
                && odb.read_header(*id).is_err()
            {
                self.damage().lost.insert(path.clone());
            }
        }
    }

    /// Looks for damage under the next entry and puts it right as far as the
    /// vault can. Whether there was any.
    fn put_right(&self, was: &[Before], asked: &[String]) -> Result<bool> {
        if self
            .damage()
            .looked
            .is_some_and(|at| at.elapsed() < LOOK_AGAIN)
        {
            return Ok(false);
        }
        let healed = match heal(&self.root, was, asked) {
            Ok(healed) => healed,
            Err(Error::Git(why)) => {
                self.is_stuck(&why);
                return Ok(false);
            }
            Err(err) => return Err(err),
        };
        let mut damage = self.damage();
        let Some(healed) = healed else {
            damage.looked = Some(Instant::now());
            return Ok(false);
        };
        damage.mended.extend(healed.mended);
        damage.lost.extend(healed.lost);
        Ok(true)
    }

    /// Puts right what was damaged in the newest entry while no KastenFlow
    /// was open: from the files, before they change. A quick look when all is
    /// well. For the holder of the vault's write lock.
    pub(crate) fn put_newest_right(&self) -> Result<()> {
        let repo = self.own_repo()?;
        let Ok(Some(newest)) = super::mend::newest_id(&repo) else {
            return Ok(());
        };
        if !whole(&repo, &self.root, newest) {
            // Of what is lost the entry after it goes on without.
            let _ = self.put_right(&[], &[])?;
        }
        Ok(())
    }

    /// Looks for small files that were cut short since the last look, so that
    /// nothing that reads an older version waits for ever. The vault's
    /// write lock is held only while they are set aside.
    pub(crate) fn set_cut_short_aside(&self, lock: &WriteLock) -> Result<()> {
        let started = SystemTime::now();
        let cut = loose::all_cut_short(&self.root, false);
        if !cut.is_empty() {
            lock.hold(|| {
                cut.iter()
                    .try_for_each(|id| loose::set_aside(&self.root, *id))
            })?;
        }
        loose::note_looked(&self.root, started);
        Ok(())
    }

    /// Looks through every entry after `sent`, which a backup did not take
    /// though it was reached: puts right what can be and keeps in mind when
    /// something in one of them is lost. Whether sending is worth another
    /// try. For the holder of the vault's write lock.
    pub(crate) fn put_unsent_right(&self, sent: Option<&str>) -> Result<bool> {
        let mended = self.put_right(&[], &[])?;
        let repo = self.own_repo()?;
        let odb = repo.odb()?;
        let mut walk = repo.revwalk()?;
        walk.push_head()?;
        if let Some(sent) = sent.and_then(|id| Oid::from_str(id).ok()) {
            let _ = walk.hide(sent);
        }
        for id in loose::all_cut_short(&self.root, true) {
            // Git walks over them, and would wait for the rest.
            loose::set_aside(&self.root, id)?;
        }
        let mut bad = Bad::default();
        for id in walk {
            // The entry itself cannot be read: git goes no further back.
            let Ok(id) = id else {
                bad.add(Oid::ZERO_SHA1, ObjectType::Commit, "an entry");
                break;
            };
            in_commit(&repo, &self.root, &odb, id, true, &mut bad)?;
        }
        let lost = bad.paths();
        self.damage().unsendable = (!lost.is_empty()).then(|| {
            format!(
                "a version of {} in its history is damaged, and no file holds it any more",
                listed(&lost)
            )
        });
        Ok(mended && lost.is_empty())
    }
}
