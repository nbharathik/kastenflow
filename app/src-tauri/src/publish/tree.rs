//! What is in the site's repository now, and one new state of it. Each new
//! state is a commit with no parent, and the branch is moved to it by force,
//! so what was taken back is not in the repository's history either. That
//! would destroy any other repository, so `write` takes only a state that was
//! read here and held the site's own mark.

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD;
use reqwest::Method;
use serde_json::{Value, json};

use super::blob::blob_id;
use super::hub::{Hub, Repo};
use crate::backup::contract::BackupError;

/// The file that says which site a repository is.
pub const MARKER: &str = ".kastenflow-site";
/// Every commit says this and no more.
pub const MESSAGE: &str = "Update the site";
/// A plain file.
const FILE: &str = "100644";

pub fn marker_text(mark: &str) -> String {
    format!("{mark}\n")
}

/// One thing in the tree that is not a folder.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Entry {
    pub path: String,
    pub mode: String,
    pub kind: String,
    pub sha: String,
}

impl Entry {
    pub fn file(path: impl Into<String>, sha: impl Into<String>) -> Entry {
        Entry {
            path: path.into(),
            mode: FILE.into(),
            kind: "blob".into(),
            sha: sha.into(),
        }
    }
}

/// The branch as it was read.
#[derive(Debug, Clone)]
pub struct Head {
    pub commit: String,
    /// It has no commit before it.
    pub first: bool,
    pub entries: Vec<Entry>,
}

impl Head {
    pub fn has(&self, path: &str) -> bool {
        self.entries.iter().any(|e| e.path == path)
    }

    /// Whether it is the site with this mark.
    pub fn is_site(&self, mark: &str) -> bool {
        let ours = blob_id(marker_text(mark).as_bytes());
        !mark.trim().is_empty()
            && self
                .entries
                .iter()
                .any(|e| e.path == MARKER && e.kind == "blob" && e.sha == ours)
    }
}

fn odd() -> BackupError {
    BackupError::other(
        "GitHub's answer about the repository could not be read, so nothing was sent",
    )
}

/// An id as git writes them, safe in a path.
fn id(value: &Value) -> Result<String, BackupError> {
    value
        .as_str()
        .filter(|id| id.len() >= 40 && id.bytes().all(|b| b.is_ascii_hexdigit()))
        .map(str::to_owned)
        .ok_or_else(odd)
}

/// The commit the branch is at; none in a repository with nothing in it.
pub async fn tip(hub: &Hub, repo: &Repo) -> Result<Option<String>, BackupError> {
    let what = "look inside the repository";
    let path = format!("/repos/{}/git/ref/heads/{}", repo.full, repo.branch);
    let reply = hub.get(&path, what).await?;
    match reply.status {
        409 => Ok(None),
        404 => {
            // No such branch: empty, or something else is in it.
            let path = format!("/repos/{}/commits?per_page=1", repo.full);
            let commits = hub.get(&path, what).await?;
            let none = commits.status == 409
                || (commits.ok() && commits.body.as_array().is_some_and(Vec::is_empty));
            if none { Ok(None) } else { Err(odd()) }
        }
        _ => Ok(Some(id(&reply.or_fail(what)?.body["object"]["sha"])?)),
    }
}

/// All that is in the repository; none when nothing is.
pub async fn read(hub: &Hub, repo: &Repo) -> Result<Option<Head>, BackupError> {
    let what = "look inside the repository";
    let Some(commit) = tip(hub, repo).await? else {
        return Ok(None);
    };
    let get = async |path: String| hub.get(&path, what).await?.or_fail(what);
    let full = &repo.full;
    let info = get(format!("/repos/{full}/git/commits/{commit}"))
        .await?
        .body;
    let tree = id(&info["tree"]["sha"])?;
    let listed = get(format!("/repos/{full}/git/trees/{tree}?recursive=1"))
        .await?
        .body;
    if listed["truncated"].as_bool() != Some(false) {
        return Err(BackupError::other(
            "The site is too large for GitHub to list, so nothing was changed",
        ));
    }
    let mut entries = Vec::new();
    for entry in listed["tree"].as_array().ok_or_else(odd)? {
        let text = |name: &str| entry[name].as_str().map(str::to_owned).ok_or_else(odd);
        if entry["type"] != "tree" {
            entries.push(Entry {
                path: text("path")?,
                mode: text("mode")?,
                kind: text("type")?,
                sha: id(&entry["sha"])?,
            });
        }
    }
    Ok(Some(Head {
        commit,
        first: info["parents"].as_array().ok_or_else(odd)?.is_empty(),
        entries,
    }))
}

/// The text of a file that is there; none when it is not text.
pub async fn text(hub: &Hub, repo: &Repo, sha: &str) -> Result<Option<String>, BackupError> {
    let what = "read a page of the site";
    let path = format!("/repos/{}/git/blobs/{sha}", repo.full);
    let body = hub.get(&path, what).await?.or_fail(what)?.body;
    let packed: String = body["content"]
        .as_str()
        .ok_or_else(odd)?
        .split_whitespace()
        .collect();
    let bytes = STANDARD.decode(packed).map_err(|_| odd())?;
    Ok(String::from_utf8(bytes).ok())
}

/// Puts a file's content into the repository, where nothing shows it until
/// a commit names it.
pub async fn upload(hub: &Hub, repo: &Repo, bytes: &[u8]) -> Result<(), BackupError> {
    let what = "take a file of the site";
    let body = json!({ "content": STANDARD.encode(bytes), "encoding": "base64" });
    let path = format!("/repos/{}/git/blobs", repo.full);
    let reply = hub
        .ask(Method::POST, &path, Some(&body), what)
        .await?
        .or_fail(what)?;
    if reply.body["sha"].as_str() != Some(blob_id(bytes).as_str()) {
        return Err(BackupError::other(
            "A file did not arrive whole at GitHub, so the site was left as it was",
        ));
    }
    Ok(())
}

/// What came of moving the branch.
#[derive(Debug, PartialEq, Eq)]
pub enum Moved {
    Done,
    /// Somebody else moved it since it was read.
    Behind,
}

/// Makes `entries` all there is in the repository, in place of `head`.
pub async fn write(
    hub: &Hub,
    repo: &Repo,
    head: &Head,
    mark: &str,
    entries: &[Entry],
) -> Result<Moved, BackupError> {
    let still = entries.iter().any(|e| e.path == MARKER);
    if !head.is_site(mark) || !still {
        return Err(not_ours(&repo.full));
    }
    let what = "take the new state of the site";
    let full = &repo.full;
    let post = async |path: String, body: Value| {
        hub.ask(Method::POST, &path, Some(&body), what)
            .await?
            .or_fail(what)
    };
    let list: Vec<Value> = entries
        .iter()
        .map(|e| json!({ "path": e.path, "mode": e.mode, "type": e.kind, "sha": e.sha }))
        .collect();
    let tree = post(format!("/repos/{full}/git/trees"), json!({ "tree": list })).await?;
    let author = hub.author()?;
    let commit = json!({
        "message": MESSAGE,
        "tree": id(&tree.body["sha"])?,
        "parents": [],
        "author": author,
        "committer": author,
    });
    let commit = post(format!("/repos/{full}/git/commits"), commit).await?;
    let commit = id(&commit.body["sha"])?;
    if tip(hub, repo).await?.as_ref() != Some(&head.commit) {
        return Ok(Moved::Behind);
    }
    let path = format!("/repos/{full}/git/refs/heads/{}", repo.branch);
    let body = json!({ "sha": commit, "force": true });
    let reply = hub.ask(Method::PATCH, &path, Some(&body), what).await?;
    if reply.status == 422 {
        return Err(BackupError::other(format!(
            "GitHub did not let the site change: {} Look at the rules for the branch in the settings of {full}",
            hub.said(&reply)
        )));
    }
    reply.or_fail(what)?;
    Ok(Moved::Done)
}

pub fn not_ours(full: &str) -> BackupError {
    BackupError::other(format!(
        "{full} is not the site of this vault, so nothing in it was changed"
    ))
}
