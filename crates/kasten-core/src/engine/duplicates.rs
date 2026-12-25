//! Finding notes that say the same thing twice (`crate::alike`), over the pages
//! and cards of a vault or of one project.

use super::Kasten;
use crate::alike::{Alike, Text, like, pairs};
use crate::error::Result;
use crate::frontmatter::split;
use crate::note::NoteMeta;

impl Kasten {
    /// The pages and cards that are alike, the most alike first: in `project`
    /// (its folder name) or everywhere, or, with `of`, only those like that note.
    pub fn duplicates(&self, project: Option<&str>, of: Option<&str>) -> Result<Vec<Alike>> {
        let wanted = |note: &NoteMeta| {
            matches!(note.kind.as_str(), "page" | "card")
                && project.is_none_or(|p| note.project.as_deref() == Some(p))
        };
        let mut read = Vec::new();
        for meta in self.list()?.into_iter().filter(wanted) {
            // A note that cannot be read now (moved a moment ago) is left out.
            if let Ok(note) = self.vault.read(&meta.path) {
                read.push((meta.path, meta.title, split(&note.text).body.to_owned()));
            }
        }
        let texts: Vec<Text> = read
            .iter()
            .map(|(path, title, body)| Text { path, title, body })
            .collect();
        let Some(of) = of else {
            return Ok(pairs(&texts));
        };
        let note = self.vault.read(of)?;
        let one = Text {
            path: of,
            title: &note.meta.title,
            body: split(&note.text).body,
        };
        Ok(like(&one, &texts))
    }
}
