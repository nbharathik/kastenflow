//! Hidden from AI: which pages, projects, folders and files no AI may see,
//! and the look an AI has at the vault. While `scope::looking` runs, the
//! files (`Vault`) and the index answer as if what is hidden were not there,
//! so a tool that forgets to ask still shows nothing. What a tool answers
//! goes through `clean` as well, for the links and names that visible pages
//! hold of hidden ones.
//!
//! The choice is `hidden_from_ai: true` (or `false`) in a page's
//! frontmatter; a project's page decides for its folder. What has no
//! frontmatter (a folder, a deck, a board) has its choice in the vault's
//! settings, under `agents.hidden`. The nearest choice wins: the page's own,
//! then the pages it is inside, then the folders, from the innermost out.
//! A project inside another page is hidden with that page, all of its folder.

mod clean;
mod cut;
mod names;
pub(crate) mod scope;
#[cfg(test)]
mod tests;

use std::collections::{HashMap, HashSet};
use std::sync::{Arc, Mutex};

pub use names::Names;

/// The key in a page's frontmatter.
pub const KEY: &str = "hidden_from_ai";

/// What an AI is told instead of the text of something hidden.
pub const TOLD: &str = "This page is hidden from AI, so it cannot be read or changed here. Only the person can show it again";

/// A page's own choice, from its frontmatter: `None` when it makes none.
/// Whatever is not plainly a no hides the page, and so does a line of the
/// key in a header that does not parse: a slip must never show a page.
pub fn own_choice(prefix: &str) -> Option<bool> {
    if !prefix.contains(KEY) {
        return None;
    }
    if let Ok(keys) = crate::frontmatter::read_map(prefix) {
        return match keys.get(KEY)? {
            serde_json::Value::Null => None,
            serde_json::Value::Bool(hidden) => Some(*hidden),
            serde_json::Value::String(text) => Some(!is_no(text)),
            _ => Some(true),
        };
    }
    let line = prefix.lines().find_map(|line| {
        line.trim_start()
            .trim_start_matches(['"', '\''])
            .strip_prefix(KEY)
    })?;
    let value = line.trim_start_matches(['"', '\'']).trim_start();
    let value = value.strip_prefix(':')?;
    Some(!is_no(value.split('#').next().unwrap_or_default()))
}

fn is_no(text: &str) -> bool {
    let text = text.trim().trim_matches(['"', '\'']).to_lowercase();
    matches!(text.as_str(), "false" | "no" | "off")
}

/// A page as the index knows it, for working out what is hidden.
#[derive(Debug, Clone)]
pub struct Page {
    pub path: String,
    pub id: Option<String>,
    pub title: String,
    pub parent: Option<String>,
    pub hidden: Option<bool>,
}

/// What is hidden from AI in a vault, at one moment.
#[derive(Debug, Default, Clone)]
pub struct Veil {
    /// Whether anything is hidden at all.
    any: bool,
    /// Pages, by `key_of` their path: hidden or not, everything weighed.
    pages: HashMap<String, bool>,
    /// The choices of folders and of files without frontmatter.
    places: HashMap<String, bool>,
    /// The ids of hidden pages.
    ids: HashSet<String>,
    /// The file names of hidden pages and files that no visible one shares.
    files: HashSet<String>,
    /// The titles of hidden pages and files, by their first word.
    titles: HashMap<String, Vec<String>>,
    /// Every one of those titles, in lower case.
    titled: HashSet<String>,
    /// Whatever a cut text may show a part of: titles, paths and file names, in lower case.
    whole: Vec<String>,
    /// The stand-ins given out for names, to be turned back when written.
    names: Arc<Mutex<Names>>,
}

/// A path as the maps here hold it: one spelling for all, so another
/// spelling of a hidden page's path is hidden too.
fn key_of(path: &str) -> String {
    let path = path.trim().replace('\\', "/").to_lowercase();
    let path = path.trim_start_matches("./").trim_matches('/');
    crate::note_name::note_stem(path).unwrap_or(path).to_owned()
}

fn file_name(path: &str) -> &str {
    path.rsplit('/').next().unwrap_or(path)
}

/// Whether a title is only a day, which says nothing about its page.
fn is_day(title: &str) -> bool {
    title.len() == 10 && title.chars().all(|c| c.is_ascii_digit() || c == '-')
}

/// Files that are things of their own, though a page beside them may share their name.
const OWN_KIND: [&str; 4] = [".deck", ".canvas", ".drawio", ".tex"];

/// Folders every vault has: a text that breaks off after one of these words says nothing of what is in it.
const PLAIN_FOLDERS: [&str; 12] = [
    "projects",
    "library",
    "inbox",
    "journal",
    "sources",
    "templates",
    "pages",
    "cards",
    "boards",
    "decks",
    "diagrams",
    "latex",
];

impl Veil {
    /// The veil over `pages`, the choices of `places` (folders and files,
    /// from the settings) and the other files there are, by path and title.
    pub fn new(
        pages: &[Page],
        places: &HashMap<String, bool>,
        others: &[(String, String)],
        names: Arc<Mutex<Names>>,
    ) -> Veil {
        let mut veil = Veil {
            places: places.iter().map(|(p, h)| (key_of(p), *h)).collect(),
            names,
            ..Veil::default()
        };
        for page in pages {
            if let (Some(hidden), Some(folder)) =
                (page.hidden, page.path.strip_suffix("/_project.md"))
            {
                veil.places.insert(key_of(folder), hidden);
            }
        }
        veil.any = pages.iter().any(|p| p.hidden == Some(true)) || veil.places.values().any(|h| *h);
        if !veil.any {
            return veil;
        }
        let by_id: HashMap<&str, &Page> = pages
            .iter()
            .filter_map(|p| Some((p.id.as_deref()?, p)))
            .collect();
        veil.hide_with_their_pages(pages, &by_id);
        for page in pages {
            let hidden = veil.weigh(page, &by_id);
            // Of two files with one key (`x.md` and `x.markdown`), hidden wins.
            let kept = veil.pages.entry(key_of(&page.path)).or_insert(hidden);
            *kept |= hidden;
        }
        veil.learn_names(pages, others);
        veil
    }

    /// Everything is hidden: for when nothing can be known.
    pub(crate) fn all(names: Arc<Mutex<Names>>) -> Veil {
        Veil {
            any: true,
            places: HashMap::from([(String::new(), true)]),
            names,
            ..Veil::default()
        }
    }

    /// The choices for the folders of projects that are inside another page
    /// and say nothing themselves: what holds for that page holds for them. A
    /// project may be in a page of another such project, so this goes on
    /// until nothing is added.
    fn hide_with_their_pages(&mut self, pages: &[Page], by_id: &HashMap<&str, &Page>) {
        let mut waiting: Vec<(&str, &Page)> = pages
            .iter()
            .filter(|page| page.hidden.is_none())
            .filter_map(|page| {
                let folder = page.path.strip_suffix("/_project.md")?;
                let holder = by_id.get(page.parent.as_deref()?)?;
                (holder.path != page.path).then_some((folder, *holder))
            })
            .collect();
        loop {
            let before = waiting.len();
            waiting.retain(|(folder, holder)| {
                let hidden = self.weigh(holder, by_id);
                if hidden {
                    self.places.insert(key_of(folder), true);
                }
                !hidden
            });
            if waiting.len() == before {
                return;
            }
        }
    }

    fn weigh(&self, page: &Page, by_id: &HashMap<&str, &Page>) -> bool {
        let mut at = page;
        // A ring of parents, made by hand, ends too.
        for _ in 0..64 {
            if let Some(hidden) = at.hidden {
                return hidden;
            }
            match at.parent.as_deref().and_then(|id| by_id.get(id)) {
                Some(parent) => at = parent,
                None => break,
            }
        }
        self.by_place(&key_of(&page.path)).unwrap_or(false)
    }

    /// The choice of the file itself or of the innermost folder with one.
    fn by_place(&self, key: &str) -> Option<bool> {
        let mut at = key;
        loop {
            if let Some(hidden) = self.places.get(at) {
                return Some(*hidden);
            }
            match at.rsplit_once('/') {
                Some((folder, _)) => at = folder,
                // The vault itself, last.
                None => return self.places.get("").copied(),
            }
        }
    }

    fn learn_names(&mut self, pages: &[Page], others: &[(String, String)]) {
        let mut shown_files = HashSet::new();
        let mut shown_titles = HashSet::new();
        let mut hidden: Vec<(&str, &str)> = Vec::new();
        let all = pages
            .iter()
            .map(|p| (p.path.as_str(), p.title.as_str(), p.id.as_deref()))
            .chain(others.iter().map(|(p, t)| (p.as_str(), t.as_str(), None)));
        for (path, title, id) in all {
            if self.hides(path) {
                hidden.push((path, title));
                self.ids.extend(id.map(str::to_owned));
            } else {
                shown_files.insert(file_name(path).to_lowercase());
                shown_titles.insert(title.trim().to_lowercase());
            }
        }
        for (path, title) in &hidden {
            self.whole.push(title.trim().to_lowercase());
            let mut rest = key_of(crate::trash::original_of(path));
            // A deck or a board is asked for without its ending as well.
            if let Some(stem) = OWN_KIND.iter().find_map(|kind| rest.strip_suffix(kind)) {
                self.pages.entry(stem.to_owned()).or_insert(true);
            }
            while let Some((folder, after)) = rest.split_once('/') {
                if !PLAIN_FOLDERS.contains(&folder) && !folder.starts_with(char::is_numeric) {
                    self.whole.push(rest.clone());
                }
                rest = after.to_owned();
            }
            self.whole.push(rest);
            // A project's folder is a name for it too.
            if let Some(folder) = path.strip_suffix("/_project.md").map(file_name)
                && folder.contains('-')
            {
                let folder = folder.to_lowercase();
                if let Some(first) = clean::first_word(&folder)
                    && self.titled.insert(folder.clone())
                {
                    self.titles.entry(first).or_default().push(folder);
                }
            }
        }
        for (path, title) in hidden {
            let file = file_name(path).to_lowercase();
            if !shown_files.contains(&file) && file != "_project.md" {
                self.files.insert(file);
            }
            let title = title.trim().to_lowercase();
            if title.is_empty() || is_day(&title) || shown_titles.contains(&title) {
                continue;
            }
            if let Some(first) = clean::first_word(&title)
                && self.titled.insert(title.clone())
            {
                self.titles.entry(first).or_default().push(title);
            }
        }
        // The longest first, so “Health notes 2026” is not taken for “Health notes”.
        for titles in self.titles.values_mut() {
            titles.sort_by_key(|t| std::cmp::Reverse(t.len()));
        }
    }

    /// Whether nothing is hidden in the vault.
    pub fn is_empty(&self) -> bool {
        !self.any
    }

    /// Whether `path` (a page, a file, a folder, or one of them in the
    /// trash) is hidden from AI.
    pub fn hides(&self, path: &str) -> bool {
        if !self.any {
            return false;
        }
        let original = crate::trash::original_of(path);
        // Something in the trash is hidden by what it said when it went, or by where it was.
        if original != path && self.pages.get(&key_of(path)) == Some(&true) {
            return true;
        }
        let key = key_of(original);
        if let Some(hidden) = self.pages.get(&key) {
            return *hidden;
        }
        if let Some(hidden) = self.places.get(&key) {
            return *hidden;
        }
        if self.beside_hidden(&key) {
            return true;
        }
        self.by_place(&key).unwrap_or(false)
    }

    /// Whether a file belongs to a hidden page or file by its name: a smart
    /// page's folder (`x.smart/`), comments and highlights (`x.highlights.json`),
    /// a PDF beside its page, a diagram's picture (`x.drawio.svg`).
    fn beside_hidden(&self, key: &str) -> bool {
        let mut start = 0;
        for part in key.split('/') {
            let end = start + part.len();
            let own = end == key.len() && OWN_KIND.iter().any(|kind| part.ends_with(kind));
            if !own {
                for (dot, _) in part.match_indices('.').filter(|(dot, _)| *dot > 0) {
                    let stem = &key[..start + dot];
                    let hidden = self.pages.get(stem).or_else(|| self.places.get(stem));
                    if hidden == Some(&true)
                        || self.places.get(&format!("{stem}.pdf")) == Some(&true)
                    {
                        return true;
                    }
                }
            }
            start = end + 1;
        }
        false
    }

    /// Whether `id` is a hidden page's.
    pub fn hides_id(&self, id: &str) -> bool {
        self.ids.contains(id)
    }

    /// Whether `project`, by its folder's name or its title, is hidden.
    pub fn hides_project(&self, project: &str) -> bool {
        self.hides(&format!("projects/{project}"))
            || self.hides(&format!(
                "projects/{}",
                crate::slug::slugify(project.trim())
            ))
    }

    /// Whether `title` is that of hidden pages only.
    pub fn hides_title(&self, title: &str) -> bool {
        self.titled.contains(&title.trim().to_lowercase())
    }

    /// The hidden ones among `paths`.
    pub fn among<'a>(&self, paths: impl IntoIterator<Item = &'a str>) -> Vec<String> {
        paths
            .into_iter()
            .filter(|p| self.hides(p))
            .map(str::to_owned)
            .collect()
    }
}
