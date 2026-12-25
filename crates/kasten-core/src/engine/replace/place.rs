//! Where a find and replace looks: under a page, in a project, in a set of
//! pages or in the whole vault. The preview and the replace ask the same
//! list, so what was not looked in cannot be written.

use std::collections::HashSet;

use serde::{Deserialize, Serialize};

use super::Kasten;
use crate::error::{Error, Result};
use crate::vault::{Vault, in_templates};

/// A place wider than a page with its sub-pages.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum ReplaceScope {
    /// Everything in the folder `projects/<slug>`.
    Project { slug: String },
    /// These notes, as a collection or a search shows them.
    Pages { paths: Vec<String> },
    /// Every note.
    Vault,
}

/// Any place a replace can be asked for.
#[derive(Clone, Copy)]
pub(super) enum Place<'a> {
    /// The page with this id or path, and all below it.
    Under(&'a str),
    Within(&'a ReplaceScope),
}

impl Place<'_> {
    /// Why a page that is not in the place is refused.
    pub(super) fn refuses(self, path: &str) -> Error {
        Error::Invalid(match self {
            Place::Under(_) => format!("{path} is not under that page, so it is not replaced"),
            Place::Within(_) => format!("{path} is not in that place, so nothing was replaced"),
        })
    }
}

/// The folder of the project `slug`, with its last slash, so that `app` is
/// never `app-old`. Refuses what is not the name of one folder.
fn project_folder(slug: &str) -> Result<String> {
    if slug.is_empty() || slug.starts_with('.') || slug.contains("..") || slug.contains(['/', '\\'])
    {
        return Err(Error::Invalid(format!("Not a project folder: {slug}")));
    }
    Ok(format!("projects/{slug}/"))
}

/// Whether a replace may touch the note at `path`: templates and AI actions
/// are not notes to replace in, and no folder on the way is a private one.
fn is_open(vault: &Vault, path: &str) -> bool {
    vault.is_note_path(path) && !in_templates(path) && !path.split('/').any(|p| p.starts_with('.'))
}

impl Kasten {
    /// The pages of `place` that a replace may touch: the page itself first
    /// under a page, as given for a set of pages, else by path.
    pub(super) fn pages_of(&self, place: Place<'_>) -> Result<Vec<String>> {
        let mut paths = match place {
            Place::Under(root) => {
                let paths = self.index().under(root)?;
                if paths.is_empty() {
                    return Err(Error::Invalid(format!("No page “{root}” to look under")));
                }
                paths
            }
            Place::Within(ReplaceScope::Vault) => self.every_path()?,
            Place::Within(ReplaceScope::Project { slug }) => {
                let folder = project_folder(slug)?;
                let mut paths = self.every_path()?;
                paths.retain(|path| path.starts_with(&folder));
                if paths.is_empty() {
                    return Err(Error::Invalid(format!("No project called {slug}")));
                }
                paths
            }
            Place::Within(ReplaceScope::Pages { paths }) => {
                let known = self.index().paths()?;
                let mut seen = HashSet::new();
                paths
                    .iter()
                    .filter(|path| known.contains(*path) && seen.insert(path.as_str()))
                    .cloned()
                    .collect()
            }
        };
        paths.retain(|path| is_open(&self.vault, path));
        Ok(paths)
    }

    /// The path of every note, sorted.
    fn every_path(&self) -> Result<Vec<String>> {
        let mut paths: Vec<String> = self.index().paths()?.into_iter().collect();
        paths.sort_unstable();
        Ok(paths)
    }
}
