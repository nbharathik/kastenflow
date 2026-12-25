//! Sends an item's files to the site, or takes them away. The site is read,
//! changed in memory and written as one new state, so a failure on the way
//! leaves it as it was.

use std::collections::{BTreeMap, BTreeSet};
use std::sync::{Mutex, MutexGuard};

use kasten_core::publish::Site;

use super::blob::blob_id;
use super::check::Checked;
use super::html::without_links;
use super::hub::{Hub, Repo};
use super::tree::{self, Entry, Head, MARKER, Moved, not_ours};
use crate::backup::contract::BackupError;

/// How often it starts again when another computer changed the site meanwhile.
const AGAIN: usize = 2;

pub enum Change<'a> {
    /// These files in place of all there is of the item `slug`. One that is
    /// `new` to the vault finds nothing there, or stands back.
    Put {
        slug: &'a str,
        files: &'a Checked,
        new: bool,
    },
    /// Nothing of the item `slug` any more.
    Out { slug: &'a str },
}

/// Items sent since KastenFlow started that the vault could not remember, by
/// their site and folder: these may be sent once more as new.
static UNRECORDED: Mutex<BTreeSet<(String, String)>> = Mutex::new(BTreeSet::new());

fn unrecorded() -> MutexGuard<'static, BTreeSet<(String, String)>> {
    UNRECORDED.lock().unwrap_or_else(|p| p.into_inner())
}

fn key(site: &Site, slug: &str) -> (String, String) {
    (site.mark.clone(), slug.to_lowercase())
}

/// Notes whether the vault remembers what was sent to `slug`.
pub fn remembered(site: &Site, slug: &str, is: bool) {
    if is {
        unrecorded().remove(&key(site, slug));
    } else {
        unrecorded().insert(key(site, slug));
    }
}

/// Brings `change` to the site.
pub async fn send(hub: &Hub, site: &Site, change: &Change<'_>) -> Result<(), BackupError> {
    for _ in 0..=AGAIN {
        let repo = open(hub, site, change).await?;
        let head = tree::read(hub, &repo)
            .await?
            .filter(|head| head.is_site(&site.mark))
            .ok_or_else(|| not_ours(&repo.full))?;
        let (entries, new) = next(hub, &repo, site, &head, change).await?;
        if entries == by_path(&head.entries) {
            return Ok(());
        }
        let there: BTreeSet<&str> = head.entries.iter().map(|e| e.sha.as_str()).collect();
        for (sha, bytes) in &new {
            if !there.contains(sha.as_str()) {
                tree::upload(hub, &repo, bytes).await?;
            }
        }
        // Who can see the repository may have changed while the files went up.
        open(hub, site, change).await?;
        let entries: Vec<Entry> = entries.into_values().collect();
        if tree::write(hub, &repo, &head, &site.mark, &entries).await? == Moved::Done {
            return Ok(());
        }
    }
    Err(BackupError::other(
        "The site was changed from somewhere else at the same time. Try again in a moment",
    ))
}

/// The site's repository, when it may take this change: it is where it was,
/// and no more people can see it than the person agreed to.
async fn open(hub: &Hub, site: &Site, change: &Change<'_>) -> Result<Repo, BackupError> {
    let repo = hub.look(&site.repo).await?;
    // Taking something away is right wherever the site is, and whoever sees it.
    if matches!(change, Change::Put { .. }) {
        if repo.public && !site.public {
            return Err(BackupError::PublicRepo {
                message: format!(
                    "{} was private and is public now, so anyone could read what is in it. Nothing was sent",
                    repo.full
                ),
                repo: repo.full,
            });
        }
        if !repo.full.eq_ignore_ascii_case(&site.repo) {
            return Err(BackupError::other(format!(
                "{} is called {} on GitHub now, and the site has another address. Choose it again, then send the page",
                site.repo, repo.full
            )));
        }
    }
    Ok(repo)
}

type Entries = BTreeMap<String, Entry>;
/// New content by its id.
type New = BTreeMap<String, Vec<u8>>;

fn by_path(entries: &[Entry]) -> Entries {
    entries
        .iter()
        .map(|e| (e.path.clone(), e.clone()))
        .collect()
}

/// Whether what stands in the item's folder is just what is sent, as after an
/// answer that was lost on the way.
fn same_files(entries: &Entries, folder: &str, files: &Checked) -> bool {
    let there: BTreeMap<&str, String> = entries
        .iter()
        .filter(|(path, _)| path.starts_with(folder))
        .map(|(path, entry)| (path.as_str(), entry.sha.clone()))
        .collect();
    let sent = files
        .files
        .iter()
        .filter(|file| file.path.starts_with(folder))
        .map(|file| (file.path.as_str(), blob_id(&file.bytes)));
    there == sent.collect()
}

/// The whole site after `change`, and the content it needs.
async fn next(
    hub: &Hub,
    repo: &Repo,
    site: &Site,
    head: &Head,
    change: &Change<'_>,
) -> Result<(Entries, New), BackupError> {
    let slug = match change {
        Change::Put { slug, .. } | Change::Out { slug } => *slug,
    };
    let folder = format!("{slug}/");
    if !super::check::item_folder(slug) {
        return Err(BackupError::other("That is not a page of the site"));
    }
    let mut entries = by_path(&head.entries);
    let before: BTreeSet<String> = entries
        .keys()
        .filter(|path| path.starts_with(&folder))
        .cloned()
        .collect();
    if let Change::Put {
        new: true, files, ..
    } = change
        && !before.is_empty()
        && !unrecorded().contains(&key(site, slug))
        && !same_files(&entries, &folder, files)
    {
        return Err(BackupError::other(format!(
            "There is a page at “{slug}” on the site already, which this computer does not know of. Get the latest of your vault from the other computer first. If the page is not in the list then, give yours another title. Nothing was sent"
        )));
    }
    entries.retain(|path, _| !before.contains(path));
    let mut new = New::new();
    let mut put = |entries: &mut Entries, path: &str, bytes: &[u8]| {
        let sha = blob_id(bytes);
        entries.insert(path.to_owned(), Entry::file(path, &sha));
        new.insert(sha, bytes.to_vec());
    };
    if let Change::Put { files, .. } = change {
        // GitHub's own page maker leaves the files alone then.
        put(&mut entries, ".nojekyll", b"");
        for file in &files.files {
            put(&mut entries, &file.path, &file.bytes);
        }
        // A link to what is not there would tell of a page that was never
        // published, or was taken back since the preview.
        if let Some((page, to)) = files.leads.iter().find(|(_, to)| !entries.contains_key(to)) {
            return Err(BackupError::other(format!(
                "The page “{page}” leads to “{to}”, which is not on the site. Look at the preview again before it goes out"
            )));
        }
    }
    // Pages of other items lose their links to what is gone, and with them its name.
    let gone: BTreeSet<&String> = before
        .iter()
        .filter(|p| !entries.contains_key(*p))
        .collect();
    if gone.iter().any(|path| path.ends_with(".html")) {
        let others: Vec<Entry> = entries
            .values()
            .filter(|e| e.kind == "blob" && e.path.ends_with(".html"))
            .filter(|e| !e.path.starts_with(&folder) && e.path.contains('/'))
            .cloned()
            .collect();
        for page in others {
            let Some(text) = tree::text(hub, repo, &page.sha).await? else {
                continue;
            };
            let is_gone = |path: &str| gone.iter().any(|g| g.as_str() == path);
            if let Some(text) = without_links(&text, &page.path, &site.url, &is_gone) {
                put(&mut entries, &page.path, text.as_bytes());
            }
        }
    }
    debug_assert!(entries.contains_key(MARKER));
    Ok((entries, new))
}
