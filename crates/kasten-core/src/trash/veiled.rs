//! The pages in the trash that hide themselves from AI, for the titles that
//! links in other pages still hold of them (`crate::veil`).

use std::collections::HashMap;
use std::fs;
use std::time::Duration;

use super::{meta_in, walk};
use crate::vault::Vault;
use crate::veil::Page;

/// A trash folder this old gets nothing more: it is named by the second.
const SETTLED: Duration = Duration::from_secs(60);

/// What each trash folder holds, read once: what is in one does not change.
#[derive(Debug, Default)]
pub(crate) struct Veiled(HashMap<String, Vec<Page>>);

impl Veiled {
    /// Every page in the trash of a folder where one hides itself; what is hidden is weighed as for any page.
    pub(crate) fn pages(&mut self, vault: &Vault) -> Vec<Page> {
        let mut found = Vec::new();
        for stamp in fs::read_dir(vault.root().join(".trash"))
            .into_iter()
            .flatten()
            .flatten()
        {
            let when = stamp.file_name().to_string_lossy().into_owned();
            if let Some(known) = self.0.get(&when) {
                found.extend(known.iter().cloned());
                continue;
            }
            let pages = pages_of(&stamp.path(), &when);
            found.extend(pages.iter().cloned());
            let settled = stamp
                .metadata()
                .and_then(|meta| meta.modified())
                .is_ok_and(|at| at.elapsed().is_ok_and(|age| age > SETTLED));
            if settled {
                self.0.insert(when, pages);
            }
        }
        found
    }
}

fn pages_of(dir: &std::path::Path, when: &str) -> Vec<Page> {
    let mut files = Vec::new();
    walk(dir, "", &mut files);
    let pages: Vec<Page> = files
        .iter()
        .filter(|original| crate::note_name::is_note(original))
        .map(|original| {
            let meta = meta_in(dir, original);
            Page {
                path: super::in_stamp(when, original),
                id: meta.id,
                title: meta.title,
                parent: meta.parent,
                hidden: meta.hidden_from_ai,
            }
        })
        .collect();
    if pages.iter().any(|page| page.hidden == Some(true)) {
        pages
    } else {
        Vec::new()
    }
}
