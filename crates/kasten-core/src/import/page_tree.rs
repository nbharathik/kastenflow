//! The pages an import makes, from notes and the folders they are in: which
//! page stands for which folder, and each one's title, id and place.

use std::collections::{BTreeSet, HashMap, HashSet};

use super::again::Standing;
use super::front::{own_id, own_title};
use super::plan::{
    Context, Names, Note, clean_title, last_part, parent_folder, slug_path, unique_titles,
};
use super::warnings::{Warn, Warnings};
use crate::frontmatter::split;
use crate::id::ulid_at;

/// A page to make: from a note, or for a folder without a note of its own.
pub(super) struct Page {
    pub note: Option<Note>,
    /// The folder it goes in.
    pub folder: String,
    /// The folder it stands for, as that folder's page.
    pub folder_of: Option<String>,
    pub title: String,
    pub path: String,
    pub id: String,
    pub standing: Standing,
}

impl Page {
    /// What it is known by in the source: a page made for a folder has the
    /// folder's name with a slash, as no note has.
    pub fn key(&self) -> String {
        match (&self.note, &self.folder_of) {
            (Some(note), _) => note.key.clone(),
            (None, Some(folder)) => format!("{folder}/"),
            (None, None) => String::new(),
        }
    }

    /// Whether it is written: new, or changed only in the folder.
    pub fn comes(&self) -> bool {
        matches!(self.standing, Standing::New | Standing::Changed(_))
    }
}

/// Notes as pages, with a page for each folder: its own note or a new one.
pub(super) fn page_tree(notes: Vec<Note>) -> Vec<Page> {
    let mut folders: BTreeSet<String> = BTreeSet::new();
    for note in &notes {
        let mut folder = parent_folder(&note.place);
        while !folder.is_empty() {
            folders.insert(folder.to_owned());
            folder = parent_folder(folder);
        }
    }
    let page = |note: Option<Note>, folder: String, folder_of: Option<String>| Page {
        note,
        folder,
        folder_of,
        title: String::new(),
        path: String::new(),
        id: String::new(),
        standing: Standing::New,
    };
    let mut pages: Vec<Page> = notes
        .into_iter()
        .map(|note| {
            let folder = parent_folder(&note.place).to_owned();
            page(Some(note), folder, None)
        })
        .collect();
    // The first page of each name in each folder, to find a folder's own note.
    let mut named: HashMap<(String, String), usize> = HashMap::new();
    for (i, p) in pages.iter().enumerate() {
        let name = p.note.as_ref().map(|n| n.name().to_lowercase());
        named
            .entry((p.folder.clone(), name.unwrap_or_default()))
            .or_insert(i);
    }
    for folder in folders {
        let name = last_part(&folder).to_lowercase();
        let found = [folder.as_str(), parent_folder(&folder)]
            .iter()
            .filter_map(|dir| named.get(&((*dir).to_owned(), name.clone())))
            .copied()
            .find(|&i| pages[i].folder_of.is_none());
        match found {
            Some(i) => pages[i].folder_of = Some(folder),
            None => pages.push(page(None, folder.clone(), Some(folder))),
        }
    }
    pages
}

/// Gives each page its title, id and path: those it has here already, or new ones.
pub(super) fn name_pages(ctx: &Context, names: &mut Names, pages: &mut [Page]) {
    let wanted: Vec<(String, String)> = pages
        .iter()
        .map(|p| {
            let title = match (&p.note, &p.standing) {
                (_, Standing::Same(e) | Standing::Edited(e) | Standing::Changed(e)) => {
                    e.title.clone()
                }
                (Some(note), _) => clean_title(
                    &own_title(split(&note.text).prefix).unwrap_or_else(|| note.name().to_owned()),
                ),
                (None, _) => clean_title(last_part(p.folder_of.as_deref().unwrap_or(""))),
            };
            let label = p
                .folder_of
                .as_deref()
                .map_or(p.folder.as_str(), parent_folder);
            (title, last_part(label).to_owned())
        })
        .collect();
    let titles = unique_titles(&wanted);
    let mut ids: HashSet<String> = HashSet::new();
    for (page, title) in pages.iter_mut().zip(titles) {
        if let Standing::Same(e) | Standing::Edited(e) | Standing::Changed(e) | Standing::Gone(e) =
            &page.standing
        {
            (page.title, page.id, page.path) = (e.title.clone(), e.id.clone(), e.path.clone());
            continue;
        }
        let dir = format!("{}/pages/{}", ctx.folder, slug_path(&page.folder));
        page.path = names.free(ctx.vault, dir.trim_end_matches('/'), &title, ".md");
        let own = page
            .note
            .as_ref()
            .and_then(|note| own_id(split(&note.text).prefix));
        page.id = match own {
            Some(id) if !(ctx.id_taken)(&id) && !ids.contains(&id) => id,
            _ => ulid_at(ctx.now.millis),
        };
        ids.insert(page.id.clone());
        page.title = title;
    }
}

/// Nothing is told of notes that stay as they are here, but which were
/// removed here, and which changed on both sides.
pub(super) fn hush_known(pages: &[Page], warnings: &mut Warnings) {
    for page in pages {
        let key = page.key();
        match page.standing {
            Standing::Same(_) => warnings.hush(&key),
            Standing::Gone(_) => {
                warnings.hush(&key);
                warnings.add(Warn::LeftAlone, page.title.as_str());
            }
            Standing::Edited(_) if page.note.is_some() => {
                warnings.hush(&key);
                warnings.add(Warn::Edited, page.title.as_str());
            }
            _ => {}
        }
    }
}
