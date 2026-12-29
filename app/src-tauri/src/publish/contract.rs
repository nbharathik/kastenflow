//! The types the window and the publishing commands share. What the vault
//! remembers, and what may leave it, is `kasten_core::publish`. The same shapes
//! are written in `app/src/features/publish/types.ts`, field for field
//! (camelCase).

use kasten_core::publish::{ItemPage, PublishAsk, Site};
use serde::{Deserialize, Serialize};

/// One file of the site: its text, a picture of the vault, or bytes the
/// window drew. Exactly one of the three.
#[derive(Debug, Clone, PartialEq, Eq, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SiteFile {
    /// From the site's root, with plain names: `my-page/index.html`.
    pub path: String,
    #[serde(default)]
    pub text: Option<String>,
    /// A picture's path in the vault.
    #[serde(default)]
    pub asset: Option<String>,
    #[serde(default)]
    pub base64: Option<String>,
}

/// What the person saw in the preview and wants on the web.
#[derive(Debug, Clone, PartialEq, Eq, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PublishSend {
    /// The item published before; none for a new one.
    #[serde(default)]
    pub id: Option<String>,
    pub ask: PublishAsk,
    pub title: String,
    pub slug: String,
    pub listed: bool,
    pub pages: Vec<ItemPage>,
    pub files: Vec<SiteFile>,
}

/// Where publishing stands on this computer.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PublishAccount {
    pub signed_in: bool,
    pub login: Option<String>,
    /// A free name to start with for the repository.
    pub suggested: String,
    pub site: Option<Site>,
}

/// What setting up the repository came to.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(
    tag = "result",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum SiteSetup {
    Ready {
        site: Site,
    },
    /// The site needs a repository anybody can read. `said` says why, in
    /// GitHub's own words where GitHub said it.
    NeedsPublic {
        repo: String,
        said: String,
    },
    /// The sign-in may not turn Pages on: the person does it at `url`.
    NeedsPages {
        repo: String,
        url: String,
    },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum LiveState {
    Building,
    Live,
    Failed,
    Unknown,
}

/// Whether what was sent can be seen yet.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SiteLive {
    pub state: LiveState,
    pub said: Option<String>,
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn a_setup_names_its_result() {
        let public = serde_json::to_value(SiteSetup::NeedsPublic {
            repo: "ada/pages".into(),
            said: "Upgrade".into(),
        })
        .unwrap();
        assert_eq!(
            public,
            json!({"result": "needsPublic", "repo": "ada/pages", "said": "Upgrade"})
        );
        let live = serde_json::to_value(SiteLive {
            state: LiveState::Building,
            said: None,
        })
        .unwrap();
        assert_eq!(live, json!({"state": "building", "said": null}));
    }

    #[test]
    fn what_the_window_sends_is_read() {
        let send: PublishSend = serde_json::from_value(json!({
            "id": null,
            "ask": {"kind": "page", "path": "a.md", "subpages": false, "skip": []},
            "title": "A", "slug": "a", "listed": false,
            "pages": [{"path": "a.md", "id": null, "title": "A", "slug": "", "mark": "m"}],
            "files": [{"path": "a/index.html", "text": "x"}],
        }))
        .unwrap();
        assert_eq!(send.files[0].text.as_deref(), Some("x"));
        assert_eq!(send.pages[0].mark, "m");
    }
}
