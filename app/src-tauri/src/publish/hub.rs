//! What publishing asks GitHub with, and a look at one repository. The
//! repositories a vault backs up to are kept out here, for every command
//! alike: notes live there, and pages never go near them.

use std::collections::BTreeSet;
use std::time::Duration;

use reqwest::Method;
use serde_json::{Value, json};

use crate::backup::contract::{BackupError, Visibility};
use crate::git_host::api::{Reply, send_within, valid_full_name, valid_name};
use crate::git_host::endpoints::Endpoints;
use crate::git_host::repos::{read_row, visibility_of};

/// A picture of the largest size on a slow line.
const WAIT: Duration = Duration::from_secs(300);

/// One page of the site.
const LOOK: Duration = Duration::from_secs(20);

/// The sign-in and the addresses.
pub struct Hub {
    pub http: reqwest::Client,
    pub ep: Endpoints,
    pub token: String,
    pub login: String,
    /// `owner/name`, in lower case, of every repository this computer backs
    /// a vault up to.
    pub backups: BTreeSet<String>,
    /// Stands in for the site's own address in a test.
    pub shown_at: Option<String>,
}

/// One repository as it is now.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Repo {
    /// As GitHub spells it now, which after a renaming is another name than
    /// the one asked for.
    pub full: String,
    pub branch: String,
    pub public: bool,
    /// Pages are on.
    pub pages: bool,
}

impl Hub {
    pub async fn ask(
        &self,
        method: Method,
        path: &str,
        body: Option<&Value>,
        what: &str,
    ) -> Result<Reply, BackupError> {
        let token = Some(self.token.as_str());
        send_within(WAIT, &self.http, &self.ep, method, path, token, body, what).await
    }

    pub async fn get(&self, path: &str, what: &str) -> Result<Reply, BackupError> {
        self.ask(Method::GET, path, None, what).await
    }

    /// Who a commit is by: the account's name and the address GitHub gives
    /// everybody, never the person's own.
    pub fn author(&self) -> Result<Value, BackupError> {
        if !valid_name(&self.login) {
            return Err(BackupError::other(
                "GitHub did not say whose sign-in this is",
            ));
        }
        Ok(json!({
            "name": self.login,
            "email": format!("{}@users.noreply.github.com", self.login),
        }))
    }

    /// GitHub's own words of a refusal, short, and never with the token.
    pub fn said(&self, reply: &Reply) -> String {
        let said = reply.body["message"].as_str().unwrap_or_default().trim();
        let said: String = said.chars().filter(|c| !c.is_control()).take(300).collect();
        if said.is_empty() || (!self.token.is_empty() && said.contains(&self.token)) {
            return format!("It answered {}.", reply.status);
        }
        said
    }

    /// Whether nobody finds anything at `url`, a page of the site: asked as
    /// any reader would, without the sign-in.
    pub async fn is_off(&self, site: &str, url: &str) -> Result<bool, BackupError> {
        let url = match &self.shown_at {
            Some(other) => url.replacen(site, other, 1),
            None => url.to_owned(),
        };
        let reply = self.http.get(url).timeout(LOOK).send().await;
        let reply = reply.map_err(|_| {
            BackupError::other("The site did not answer, so nobody can say whether it is still up")
        })?;
        Ok(matches!(reply.status().as_u16(), 404 | 410))
    }

    fn refuse_backup(&self, full: &str) -> Result<(), BackupError> {
        if self.backups.contains(&full.to_lowercase()) {
            return Err(BackupError::other(format!(
                "{full} is a backup of your notes. Published pages need a repository of their own"
            )));
        }
        Ok(())
    }

    /// Looks at `full`, and refuses a backup, one that is put away, one this
    /// sign-in cannot write to, and one GitHub does not say who can see.
    pub async fn look(&self, full: &str) -> Result<Repo, BackupError> {
        if !valid_full_name(full) {
            return Err(BackupError::other(
                "That is not a repository name; write it as owner/name",
            ));
        }
        self.refuse_backup(full)?;
        let what = "look at the repository";
        let reply = self.get(&format!("/repos/{full}"), what).await?;
        if reply.status == 404 {
            return Err(BackupError::NotFound {
                message: format!("GitHub shows no repository {full} to this sign-in"),
            });
        }
        self.read(&reply.or_fail(what)?.body)
    }

    /// `look`, for an answer that is there already.
    pub fn read(&self, body: &Value) -> Result<Repo, BackupError> {
        let full = body["full_name"]
            .as_str()
            .filter(|name| valid_full_name(name))
            .ok_or_else(|| BackupError::other("GitHub's answer named no repository"))?;
        self.refuse_backup(full)?;
        if read_row(body).is_none_or(|row| row.is_backup) {
            return Err(BackupError::other(format!(
                "{full} is marked as a backup of notes. Published pages need a repository of their own"
            )));
        }
        if body["archived"].as_bool() == Some(true) {
            return Err(BackupError::other(format!(
                "{full} is archived on GitHub, so nothing can be sent to it"
            )));
        }
        if body["permissions"]["push"].as_bool() == Some(false) {
            return Err(BackupError::CannotWrite {
                message: format!("This sign-in can see {full} but not write to it"),
            });
        }
        let public = match visibility_of(body) {
            Visibility::Public => true,
            Visibility::Private => false,
            Visibility::Unknown => {
                return Err(BackupError::other(format!(
                    "GitHub did not say who can see {full}, so nothing was sent"
                )));
            }
        };
        let branch = body["default_branch"].as_str().unwrap_or("main");
        let plain = |b: &str| {
            !b.is_empty()
                && !b.contains("..")
                && b.chars()
                    .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.' | '/'))
        };
        if !plain(branch) {
            return Err(BackupError::other(format!(
                "The branch of {full} has a name KastenFlow cannot use"
            )));
        }
        Ok(Repo {
            full: full.to_owned(),
            branch: branch.to_owned(),
            public,
            pages: body["has_pages"].as_bool() == Some(true),
        })
    }
}
