//! The repository the pages go to: making one, taking one that is there,
//! opening it to the public when the account needs that, and turning GitHub
//! Pages on. A repository counts as the vault's site by its marker file alone;
//! one with anything else in it is never written to.

use std::collections::BTreeSet;
use std::sync::Mutex;

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD;
use kasten_core::publish::Site;
use reqwest::Method;
use serde_json::{Value, json};

use super::contract::{LiveState, SiteLive, SiteSetup};
use super::hub::{Hub, Repo};
use super::tree::{self, Head, MARKER, MESSAGE, marker_text, not_ours};
use crate::backup::contract::BackupError;
use crate::git_host::api::{Reply, valid_name};
use crate::git_host::endpoints::WEB;
use crate::git_host::repos::{get_row, name_available};

const DESCRIPTION: &str = "Pages published with KastenFlow";

/// Repositories the person said may be public, since KastenFlow started, so
/// that a second look at one does not ask again.
static AGREED: Mutex<BTreeSet<String>> = Mutex::new(BTreeSet::new());

fn agreed(full: &str) -> bool {
    let agreed = AGREED.lock().unwrap_or_else(|p| p.into_inner());
    agreed.contains(&full.to_lowercase())
}

/// What the vault knows of its site.
#[derive(Debug, Clone, Default)]
pub struct Known {
    /// The words that stand in the marker file.
    pub mark: String,
    pub site: Option<Site>,
    /// Folders of what is published.
    pub slugs: Vec<String>,
}

impl Known {
    /// Whether the person agreed that `repo` is public.
    fn may_be_public(&self, repo: &Repo) -> bool {
        let recorded = self
            .site
            .as_ref()
            .is_some_and(|s| s.public && s.repo.eq_ignore_ascii_case(&repo.full));
        recorded || agreed(&repo.full)
    }

    /// A new site would leave what is published on the old one, out of sight.
    fn may_start_new(&self) -> Result<(), BackupError> {
        match &self.site {
            Some(site) if !self.slugs.is_empty() => Err(BackupError::other(format!(
                "Pages of this vault are on {} already. Take them back first, then choose another repository",
                site.repo
            ))),
            _ => Ok(()),
        }
    }
}

/// Makes the private repository `name` and puts its pages on the web.
pub async fn create(hub: &Hub, known: &Known, name: &str) -> Result<SiteSetup, BackupError> {
    known.may_start_new()?;
    if !valid_name(name) || name.to_lowercase().ends_with(".git") {
        return Err(BackupError::other(
            "A repository name can have letters, numbers, dashes, dots and underscores",
        ));
    }
    hub.author()?;
    let what = "make the repository";
    let body = json!({
        "name": name,
        "private": true,
        "description": DESCRIPTION,
        "has_issues": false,
        "has_projects": false,
        "has_wiki": false,
        "auto_init": false,
    });
    let reply = hub
        .ask(Method::POST, "/user/repos", Some(&body), what)
        .await?;
    let said = reply.body.to_string().to_lowercase();
    if reply.status == 422 && said.contains("already exists") {
        let full = format!("{}/{name}", hub.login);
        let existing = get_row(&hub.http, &hub.ep, Some(&hub.token), &full).await;
        return Err(BackupError::NameTaken {
            message: format!("You already have a repository named {name}. Pick another name"),
            existing: existing.ok().flatten().map(|(row, _)| Box::new(row)),
        });
    }
    let repo = hub.read(&reply.or_fail(what)?.body)?;
    if repo.public {
        return Err(BackupError::PublicRepo {
            message: format!(
                "GitHub made {} as a public repository, though a private one was asked for. Nothing was sent to it",
                repo.full
            ),
            repo: repo.full,
        });
    }
    mark(hub, &repo, &known.mark).await?;
    turn_on(hub, &repo, known).await
}

/// Takes `full`, which the person picked: an empty repository, or the
/// vault's own site, from before or after its settings were changed on GitHub.
pub async fn take(hub: &Hub, known: &Known, full: &str) -> Result<SiteSetup, BackupError> {
    let repo = hub.look(full).await?;
    let head = tree::read(hub, &repo).await?;
    may_be_site(&repo, head.as_ref(), known)?;
    if repo.public && !known.may_be_public(&repo) {
        return Ok(SiteSetup::NeedsPublic {
            said: format!("{} is public on GitHub.", repo.full),
            repo: repo.full,
        });
    }
    if head.is_none() {
        mark(hub, &repo, &known.mark).await?;
    }
    turn_on(hub, &repo, known).await
}

/// Refuses a repository that holds anything but this vault's site.
fn may_be_site(repo: &Repo, head: Option<&Head>, known: &Known) -> Result<(), BackupError> {
    let Some(head) = head else {
        return known.may_start_new();
    };
    if head.is_site(&known.mark) {
        return Ok(());
    }
    Err(BackupError::other(if head.has(MARKER) {
        format!(
            "{} holds the published pages of another vault. Choose an empty repository",
            repo.full
        )
    } else {
        format!(
            "{} has files of its own in it. Choose an empty repository, so that nothing in it is lost",
            repo.full
        )
    }))
}

/// Makes `full` public, after the person read what that means. All that
/// would be seen is looked at first: nothing but the site may be in it, now
/// or in its history.
pub async fn open_up(hub: &Hub, known: &Known, full: &str) -> Result<SiteSetup, BackupError> {
    let repo = hub.look(full).await?;
    let head = tree::read(hub, &repo).await?;
    may_be_site(&repo, head.as_ref(), known)?;
    if let Some(head) = &head {
        only_the_site(hub, &repo, head, known).await?;
    }
    if !repo.public {
        nothing_beside(hub, &repo).await?;
        let what = "make the repository public";
        let path = format!("/repos/{}", repo.full);
        let body = json!({ "private": false });
        let reply = hub.ask(Method::PATCH, &path, Some(&body), what).await?;
        let reply = match reply.status {
            403 | 404 if !limited(&reply) => {
                return Err(BackupError::NoAccess {
                    message: format!(
                        "This sign-in cannot change who sees {}. Make it public in its settings on GitHub, then choose it here",
                        repo.full
                    ),
                });
            }
            _ => reply.or_fail(what)?,
        };
        if reply.body["private"].as_bool() != Some(false) {
            return Err(BackupError::other(
                "GitHub did not make the repository public; try again or change it in its settings",
            ));
        }
    }
    AGREED
        .lock()
        .unwrap_or_else(|p| p.into_inner())
        .insert(repo.full.to_lowercase());
    let repo = Repo {
        public: true,
        ..repo
    };
    if head.is_none() {
        mark(hub, &repo, &known.mark).await?;
    }
    turn_on(hub, &repo, known).await
}

fn limited(reply: &Reply) -> bool {
    matches!(
        reply.clone().or_fail(""),
        Err(BackupError::RateLimited { .. })
    )
}

/// Refuses a repository with words beside its files, which would be public
/// with it: issues, a wiki, discussions. They are left as they
/// are, since somebody may use them. GitHub does not say whether anything is
/// in a wiki or in the discussions, so that they are on is enough.
async fn nothing_beside(hub: &Hub, repo: &Repo) -> Result<(), BackupError> {
    let refuse = |what: &str| {
        Err(BackupError::other(format!(
            "{} was left private: {what}, and everyone could read it. Choose a new repository for the pages",
            repo.full
        )))
    };
    let what = "look inside the repository";
    let about = hub
        .get(&format!("/repos/{}", repo.full), what)
        .await?
        .or_fail(what)?
        .body;
    let off = |key: &str| about[key].as_bool() == Some(false);
    if !off("has_wiki") {
        return refuse("it can have a wiki");
    }
    if !off("has_discussions") {
        return refuse("it can have discussions");
    }
    if !off("has_issues") {
        let path = format!("/repos/{}/issues?state=all&per_page=1", repo.full);
        let found = hub.get(&path, what).await?;
        // Not allowed to look is no answer either.
        if !found.ok() || found.body.as_array().is_none_or(|list| !list.is_empty()) {
            return refuse("it has issues, or this sign-in may not look at them");
        }
    }
    Ok(())
}

/// Refuses a repository in which anything but the site can be seen: another
/// file, an older version, another branch, a tag, a pull request.
async fn only_the_site(
    hub: &Hub,
    repo: &Repo,
    head: &Head,
    known: &Known,
) -> Result<(), BackupError> {
    let of_site = |path: &str| {
        matches!(
            path,
            MARKER | ".nojekyll" | "index.html" | "404.html" | "CNAME"
        ) || path.split_once('/').is_some_and(|(folder, _)| {
            folder == "look" || known.slugs.iter().any(|slug| slug == folder)
        })
    };
    let refuse = |what: String| {
        Err(BackupError::other(format!(
            "{} was left private: {what}. Everything in a public repository can be read by anyone",
            repo.full
        )))
    };
    if let Some(other) = head
        .entries
        .iter()
        .find(|e| e.kind != "blob" || !of_site(&e.path))
    {
        return refuse(format!("“{}” in it is not one of your pages", other.path));
    }
    if !head.first {
        return refuse("it has older versions in its history".into());
    }
    let what = "look inside the repository";
    for (kind, most) in [("heads", 1), ("tags", 0), ("pull", 0)] {
        let path = format!("/repos/{}/git/matching-refs/{kind}/", repo.full);
        let refs = hub.get(&path, what).await?.or_fail(what)?;
        let count = refs.body.as_array().map(Vec::len);
        if count.is_none_or(|count| count > most) {
            return refuse("it has other branches, tags or pull requests".into());
        }
    }
    Ok(())
}

/// Writes the marker as the first file of an empty repository. GitHub's
/// call for one file is the only one that works in a repository without any.
async fn mark(hub: &Hub, repo: &Repo, mark: &str) -> Result<(), BackupError> {
    if mark.trim().is_empty() {
        return Err(not_ours(&repo.full));
    }
    let what = "set the repository up";
    let author = hub.author()?;
    let body = json!({
        "message": MESSAGE,
        "content": STANDARD.encode(marker_text(mark)),
        "author": author,
        "committer": author,
    });
    let path = format!("/repos/{}/contents/{MARKER}", repo.full);
    // Without the id of an older one, GitHub refuses to write over a file.
    hub.ask(Method::PUT, &path, Some(&body), what)
        .await?
        .or_fail(what)?;
    Ok(())
}

/// Turns Pages on and answers the site, or what is in the way. Whether the
/// account may have pages from a private repository is not guessed: GitHub
/// says so when it is asked to turn them on.
async fn turn_on(hub: &Hub, repo: &Repo, known: &Known) -> Result<SiteSetup, BackupError> {
    let what = "turn the pages on";
    let path = format!("/repos/{}/pages", repo.full);
    let body = json!({ "source": { "branch": repo.branch, "path": "/" } });
    let reply = hub.ask(Method::POST, &path, Some(&body), what).await?;
    if reply.ok() {
        return ready(repo, known, &reply.body);
    }
    if reply.status == 409 {
        return is_on(hub, repo, known).await;
    }
    if reply.status == 401 || limited(&reply) {
        reply.or_fail(what)?;
        return Err(BackupError::other("GitHub could not turn the pages on"));
    }
    let words = reply.body["message"]
        .as_str()
        .unwrap_or_default()
        .to_lowercase();
    if reply.status == 404 || (reply.status == 403 && words.contains("not accessible")) {
        // The person may have turned them on by hand.
        return if hub.look(&repo.full).await?.pages {
            is_on(hub, repo, known).await
        } else {
            Ok(needs_pages(repo))
        };
    }
    let of_the_plan = ["plan", "upgrade", "private"]
        .iter()
        .any(|word| words.contains(word));
    if matches!(reply.status, 403 | 422) && of_the_plan && !repo.public {
        return Ok(SiteSetup::NeedsPublic {
            repo: repo.full.clone(),
            said: hub.said(&reply),
        });
    }
    if reply.status == 403 {
        return Ok(needs_pages(repo));
    }
    Err(BackupError::other(format!(
        "GitHub could not turn the pages on. {}",
        hub.said(&reply)
    )))
}

fn needs_pages(repo: &Repo) -> SiteSetup {
    SiteSetup::NeedsPages {
        repo: repo.full.clone(),
        url: format!("{WEB}/{}/settings/pages", repo.full),
    }
}

/// The site of a repository whose Pages are on already.
async fn is_on(hub: &Hub, repo: &Repo, known: &Known) -> Result<SiteSetup, BackupError> {
    let what = "look at the pages";
    let reply = hub
        .get(&format!("/repos/{}/pages", repo.full), what)
        .await?;
    if matches!(reply.status, 403 | 404) && !limited(&reply) {
        // Pages are on, but this sign-in may not see how. The address GitHub
        // gives every repository leads to the site then, also where the
        // person set another one.
        let (owner, name) = repo.full.split_once('/').unwrap_or_default();
        let host = format!("{}.github.io", owner.to_lowercase());
        let url = if name.eq_ignore_ascii_case(&host) {
            format!("https://{host}/")
        } else {
            format!("https://{host}/{name}/")
        };
        return ready(repo, known, &json!({ "html_url": url }));
    }
    let body = reply.or_fail(what)?.body;
    let source = &body["source"];
    let ours = body["build_type"] != "workflow"
        && source["branch"].as_str() == Some(repo.branch.as_str())
        && source["path"].as_str() == Some("/");
    if ours {
        ready(repo, known, &body)
    } else {
        Ok(needs_pages(repo))
    }
}

fn ready(repo: &Repo, known: &Known, pages: &Value) -> Result<SiteSetup, BackupError> {
    let said = pages["html_url"].as_str().unwrap_or_default();
    let url = address(said).ok_or_else(|| {
        BackupError::other(if said.starts_with("http://") {
            format!(
                "GitHub shows the site at {said}, which is not secure. Turn on “Enforce HTTPS” for its pages at {WEB}/{}/settings/pages",
                repo.full
            )
        } else {
            "GitHub did not say where the site can be seen. Try again in a moment".to_owned()
        })
    })?;
    Ok(SiteSetup::Ready {
        site: Site {
            repo: repo.full.clone(),
            url,
            public: repo.public,
            mark: known.mark.clone(),
        },
    })
}

/// The site's address as GitHub gave it, with its last slash.
fn address(said: &str) -> Option<String> {
    let url = reqwest::Url::parse(said).ok()?;
    let plain = url.scheme() == "https"
        && url.username().is_empty()
        && url.password().is_none()
        && url.query().is_none()
        && url.fragment().is_none()
        && url.host_str().is_some_and(|host| host.contains('.'));
    let text = url.as_str();
    plain.then(|| {
        if text.ends_with('/') {
            text.to_owned()
        } else {
            format!("{text}/")
        }
    })
}

/// A free name for a new repository. The name is part of every link, so it
/// says nothing of the vault.
pub async fn free_name(hub: &Hub) -> String {
    let first = "pages".to_owned();
    for name in [
        first.clone(),
        "my-pages".into(),
        "pages-2".into(),
        "pages-3".into(),
    ] {
        match name_available(&hub.http, &hub.ep, &hub.token, &hub.login, &name).await {
            Ok(true) => return name,
            Ok(false) => {}
            // Not known now; making it says whether it is taken.
            Err(_) => break,
        }
    }
    first
}

/// Whether what was sent last can be seen. A finished build of an older
/// state is no answer yet.
pub async fn live(hub: &Hub, site: &Site) -> Result<SiteLive, BackupError> {
    let what = "look at the pages";
    let repo = hub.look(&site.repo).await?;
    let reply = hub
        .get(&format!("/repos/{}/pages/builds/latest", repo.full), what)
        .await?;
    if matches!(reply.status, 403 | 404) && !limited(&reply) {
        return Ok(SiteLive {
            state: LiveState::Unknown,
            said: None,
        });
    }
    let body = reply.or_fail(what)?.body;
    let of = body["commit"].as_str();
    let latest = of.is_none() || tree::tip(hub, &repo).await?.as_deref() == of;
    let state = match body["status"].as_str() {
        Some("built" | "errored") if !latest => LiveState::Building,
        Some("built") => LiveState::Live,
        Some("errored") => LiveState::Failed,
        Some("building" | "queued") => LiveState::Building,
        _ => LiveState::Unknown,
    };
    let said = body["error"]["message"]
        .as_str()
        .filter(|s| state == LiveState::Failed && !s.contains(&hub.token))
        .map(|s| s.chars().take(300).collect());
    Ok(SiteLive { state, said })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_site_has_a_secure_address_with_a_slash() {
        let of = |said| address(said);
        assert_eq!(
            of("https://ada.github.io/pages").as_deref(),
            Some("https://ada.github.io/pages/")
        );
        assert_eq!(
            of("https://notes.example.org/").as_deref(),
            Some("https://notes.example.org/")
        );
        for bad in [
            "",
            "http://ada.github.io/pages/",
            "https://me:x@ada.github.io/",
            "https://ada.github.io/?a",
            "javascript:alert(1)",
        ] {
            assert_eq!(of(bad), None, "{bad}");
        }
    }
}
