//! Published pages: what may leave the vault for the web (source.rs), and
//! what the vault remembers of what is there (record.rs). Nothing here talks
//! to the network: the desktop app renders and sends the pages.
//! The window has the same shapes in app/src/features/publish/types.ts.

pub(crate) mod record;
pub(crate) mod slugs;
pub(crate) mod source;

pub use record::RECORD_PATH;

use serde::{Deserialize, Serialize};

use crate::studio::folder_of_page;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum PublishKind {
    #[default]
    Page,
    Project,
    Deck,
}

/// What the person wants on the web.
#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PublishAsk {
    pub kind: PublishKind,
    /// The note's path, the project's `_project.md`, or the deck's.
    pub path: String,
    /// A page: its sub-pages go with it. Those of a project's page are
    /// everything in the project.
    #[serde(default)]
    pub subpages: bool,
    /// Paths of pages the person left out by hand.
    #[serde(default)]
    pub skip: Vec<String>,
}

impl PublishAsk {
    /// Whether it asks for all of a project, as one or as its page with what
    /// is inside it.
    pub(crate) fn whole_project(&self) -> bool {
        match self.kind {
            PublishKind::Project => true,
            PublishKind::Page => self.subpages && folder_of_page(&self.path).is_some(),
            PublishKind::Deck => false,
        }
    }
}

/// One page as it may leave the vault: no frontmatter, nothing about who or when.
#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SourcePage {
    pub path: String,
    pub id: Option<String>,
    pub title: String,
    pub icon: Option<String>,
    pub cover: Option<String>,
    /// The code of the language it says it is written in.
    pub language: Option<String>,
    /// The page it is a sub-page of, when that one goes out too.
    pub parent: Option<String>,
    /// Its folder on the site: "" for the first page, else one plain name.
    pub slug: String,
    pub body: String,
    /// Changes when anything that is published of the page changes.
    pub mark: String,
}

/// Why something of the project or page does not go out.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum LeftOutWhy {
    Locked,
    Skipped,
    Journal,
    File,
    /// A project of its own inside it, which is published by itself.
    Project,
    Unreadable,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LeftOut {
    pub path: String,
    pub title: String,
    pub why: LeftOutWhy,
}

#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PublishSource {
    pub kind: PublishKind,
    pub path: String,
    pub title: String,
    /// The item's folder on the site.
    pub slug: String,
    /// The first is the page the link opens.
    pub pages: Vec<SourcePage>,
    pub left_out: Vec<LeftOut>,
}

/// The repository and address the pages go to.
#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Site {
    /// `owner/name` on GitHub.
    pub repo: String,
    /// The site's address, ending in a slash.
    pub url: String,
    /// Anybody can read the repository, not only the pages.
    #[serde(default)]
    pub public: bool,
    /// Which site it is: the same words stand in the repository.
    pub mark: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ItemPage {
    pub path: String,
    #[serde(default)]
    pub id: Option<String>,
    pub title: String,
    pub slug: String,
    pub mark: String,
}

/// One thing that is on the web, as the vault remembers it.
#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Item {
    /// Empty for one that goes out for the first time: recording it gives one.
    pub id: String,
    pub kind: PublishKind,
    pub path: String,
    pub title: String,
    pub slug: String,
    #[serde(default)]
    pub subpages: bool,
    #[serde(default)]
    pub skip: Vec<String>,
    /// Search engines may list it.
    #[serde(default)]
    pub listed: bool,
    pub pages: Vec<ItemPage>,
    /// The files of its pictures, which are named by what is in them: another
    /// one means that a picture changed, also under the same name in the vault.
    #[serde(default)]
    pub pictures: Vec<String>,
    /// When it last went out (ISO time); recording it writes the time.
    #[serde(default)]
    pub at: String,
}

/// An item next to what the vault holds now.
#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PublishedNow {
    #[serde(flatten)]
    pub item: Item,
    /// Pages whose text, title or picture is another now.
    pub changed: usize,
    /// Pages that would go out for the first time.
    pub added: usize,
    /// Published pages that would no longer go out.
    pub gone: usize,
    /// What it was made from is in the trash or gone.
    pub missing: bool,
    /// Its page was locked since.
    pub locked: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Published {
    pub site: Option<Site>,
    pub items: Vec<PublishedNow>,
}
