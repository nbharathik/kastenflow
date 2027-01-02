//! What may leave the vault for the web, and what stays and why. The lock of
//! a page and its text are read from its file, never from the index, and a
//! page whose frontmatter cannot be read stays: nobody can tell whether it is
//! locked, and its keys could be taken for its text.

use std::collections::{HashMap, HashSet};

use serde_json::Value;

use super::{
    Item, ItemPage, LeftOut, LeftOutWhy, PublishAsk, PublishKind, PublishSource, SourcePage, slugs,
};
use crate::error::Error;
use crate::frontmatter::{read_map, split};
use crate::note::{AI_ACTION, AUTOMATION, NoteFile, NoteMeta, content_hash};
use crate::structure::arranged;
use crate::studio::folder_of_page;
use crate::vault::{Vault, in_templates};

/// Why nothing can go out for what was asked.
#[derive(Debug)]
pub(crate) enum Refused {
    Missing(String),
    Locked(String),
    Other(Error),
}

impl From<Refused> for Error {
    fn from(refused: Refused) -> Error {
        match refused {
            Refused::Missing(path) => Error::NotFound(path),
            Refused::Locked(title) => Error::Invalid(format!(
                "“{title}” is locked, so it stays in the vault. Unlock it first to publish it"
            )),
            Refused::Other(err) => err,
        }
    }
}

fn refuse(words: String) -> Refused {
    Refused::Other(Error::Invalid(words))
}

/// The text begins like frontmatter that nothing closes, which would read as
/// the note's own words.
fn unclosed(body: &str) -> bool {
    let mut lines = body.lines();
    lines.next().is_some_and(|first| first.trim_end() == "---")
        && lines
            .find(|line| !line.trim().is_empty())
            .and_then(|line| line.split_once(':'))
            .is_some_and(|(key, rest)| {
                !key.is_empty()
                    && key
                        .chars()
                        .all(|c| c.is_alphanumeric() || "_- ".contains(c))
                    && (rest.is_empty() || rest.starts_with([' ', '\t']))
            })
}

/// Whether a `locked` value keeps the page here: all but a plain no.
fn keeps_here(value: Option<&Value>) -> bool {
    match value {
        None | Some(Value::Null | Value::Bool(false)) => false,
        Some(Value::String(said)) => {
            !["", "false", "no", "off"].contains(&said.trim().to_lowercase().as_str())
        }
        Some(_) => true,
    }
}

/// The page's file, or why it stays in the vault.
fn readable(vault: &Vault, path: &str) -> Result<NoteFile, LeftOutWhy> {
    let note = vault.read(path).map_err(|_| LeftOutWhy::Unreadable)?;
    let parts = split(&note.text);
    let keys = read_map(parts.prefix).map_err(|_| LeftOutWhy::Unreadable)?;
    if parts.prefix.trim_start_matches('\u{feff}').is_empty() && unclosed(parts.body) {
        return Err(LeftOutWhy::Unreadable);
    }
    if note.meta.locked || keeps_here(keys.get("locked")) {
        return Err(LeftOutWhy::Locked);
    }
    Ok(note)
}

/// Whether the note is of a kind that is never published: chats, templates,
/// AI actions and automations, by what they say or by where they are.
fn never(note: &NoteMeta) -> bool {
    ["chat", "template", AI_ACTION, AUTOMATION].contains(&note.kind.as_str())
        || note.path.starts_with("chats/")
        || in_templates(&note.path)
        || crate::companions::in_folder(&note.path)
}

fn is_journal(note: &NoteMeta) -> bool {
    note.kind == "journal"
        || note.path.starts_with("journal/")
        || crate::journal_path::project_journal_of(&note.path).is_some()
}

/// Why the note does not go along with the page or project it belongs to.
fn stays_by_kind(note: &NoteMeta) -> Option<LeftOutWhy> {
    if is_journal(note) {
        Some(LeftOutWhy::Journal)
    } else if note.kind == "project" {
        Some(LeftOutWhy::Project)
    } else if never(note) || note.path.starts_with("inbox/") {
        Some(LeftOutWhy::File)
    } else {
        None
    }
}

/// The notes with their places in the tree, as the sidebar shows them.
pub(crate) struct Tree<'a> {
    by_path: HashMap<&'a str, &'a NoteMeta>,
    by_id: HashMap<&'a str, &'a NoteMeta>,
    /// The sub-pages of the page at a path, in their order.
    below: HashMap<&'a str, Vec<NoteMeta>>,
}

impl<'a> Tree<'a> {
    pub(crate) fn of(notes: &'a [NoteMeta]) -> Tree<'a> {
        let by_path = notes.iter().map(|n| (n.path.as_str(), n)).collect();
        let mut by_id: HashMap<&str, &NoteMeta> = HashMap::new();
        for note in notes {
            if let Some(id) = &note.id {
                by_id.entry(id).or_insert(note);
            }
        }
        let mut tree = Tree {
            by_path,
            by_id,
            below: HashMap::new(),
        };
        let mut below: HashMap<&str, Vec<NoteMeta>> = HashMap::new();
        for note in notes {
            if let Some(parent) = tree.above(note) {
                below.entry(&parent.path).or_default().push(note.clone());
            }
        }
        for (path, children) in &mut below {
            let order = &tree.by_path[path].children_order;
            *children = arranged(order, std::mem::take(children));
        }
        tree.below = below;
        tree
    }

    /// The page `note` is a sub-page of: only pages and projects hold any.
    fn above(&self, note: &NoteMeta) -> Option<&'a NoteMeta> {
        let parent = *self.by_id.get(note.parent.as_deref()?)?;
        let holds = parent.kind == "page" || parent.kind == "project";
        (holds && parent.path != note.path).then_some(parent)
    }

    /// The note a published item was made from, where it is now.
    pub(crate) fn root_of(&self, item: &Item) -> Option<&'a NoteMeta> {
        let first = item.pages.first();
        let id = first.and_then(|page| page.id.as_deref());
        let there = self.by_path.get(item.path.as_str()).copied();
        let same = |note: &&NoteMeta| id.is_none() || note.id.is_none() || note.id.as_deref() == id;
        there
            .filter(|note| id.is_some() && note.id.as_deref() == id)
            .or_else(|| self.by_id.get(id?).copied())
            .or_else(|| there.filter(same))
    }

    pub(crate) fn id_at(&self, path: &str) -> Option<&'a str> {
        self.by_path.get(path)?.id.as_deref()
    }

    pub(crate) fn path_of(&self, id: &str) -> Option<&'a str> {
        self.by_id.get(id).map(|note| note.path.as_str())
    }

    /// All that belongs to what is asked for, the asked page first.
    fn belongs(&self, ask: &PublishAsk, root: &'a NoteMeta) -> Vec<&'a NoteMeta> {
        let mut found = Walk::default();
        let project = ask.whole_project();
        if !project && !ask.subpages {
            return vec![root];
        }
        self.walk(root, true, &mut found);
        if let Some(folder) = root.project.as_deref().filter(|_| project) {
            let mut inside: Vec<&NoteMeta> = self
                .by_path
                .values()
                .copied()
                .filter(|n| n.project.as_deref() == Some(folder))
                .collect();
            // Pages, then cards, then the rest, as the sidebar has them.
            let place = |n: &NoteMeta| match n.kind.as_str() {
                "page" => 0,
                "card" => 1,
                _ => 2,
            };
            inside.sort_by_cached_key(|n| (place(n), n.title.to_lowercase(), n.path.clone()));
            // The ones at the top with what is below them; then any that a
            // page outside, or two pages in a ring, would hide.
            for note in &inside {
                if self.above(note).is_none() {
                    self.walk(note, false, &mut found);
                }
            }
            for note in inside {
                self.walk(note, false, &mut found);
            }
        }
        found.notes
    }

    fn walk(&self, note: &'a NoteMeta, root: bool, found: &mut Walk<'a>) {
        // Not by calling itself: pages can be nested very deep.
        let mut next = vec![note];
        while let Some(note) = next.pop() {
            if !found.seen.insert(&note.path) {
                continue;
            }
            found.notes.push(note);
            let first = root && found.notes.len() == 1;
            if !first && stays_by_kind(note).is_some() {
                continue;
            }
            let below = self.below.get(note.path.as_str()).into_iter().flatten();
            next.extend(
                below
                    .rev()
                    .filter_map(|child| self.by_path.get(child.path.as_str()).copied()),
            );
        }
    }
}

#[derive(Default)]
struct Walk<'a> {
    seen: HashSet<&'a str>,
    notes: Vec<&'a NoteMeta>,
}

/// The language of the pages that name none.
fn vault_language(vault: &Vault) -> Option<String> {
    crate::config::Config::load(vault.root()).ok()?.language
}

/// Changes when anything that is published of the page does. A page that says
/// no language has the mark it always had.
fn mark(meta: &NoteMeta, language: Option<&str>, body: &str) -> String {
    let icon = meta.icon.as_deref().unwrap_or_default();
    let cover = meta.cover.as_deref().unwrap_or_default();
    let mut parts = vec![meta.title.as_str(), icon, cover, body];
    parts.extend(language);
    content_hash(&parts.join("\0"))
}

/// The language written at `value`, when it is a language's code.
fn language_of(value: Option<&Value>) -> Option<String> {
    let code = value?.as_str()?;
    crate::ops::is_language(code).then(|| code.to_owned())
}

fn source_page(note: NoteFile, usual: Option<&str>) -> SourcePage {
    let parts = split(&note.text);
    let body = parts.body.to_owned();
    let front = read_map(parts.prefix).unwrap_or_default();
    let language = language_of(front.get(crate::ops::LANGUAGE)).or(usual.map(str::to_owned));
    SourcePage {
        mark: mark(&note.meta, language.as_deref(), &body),
        language,
        path: note.meta.path,
        id: note.meta.id,
        title: note.meta.title,
        icon: note.meta.icon,
        cover: note.meta.cover,
        parent: None,
        slug: String::new(),
        body,
    }
}

fn deck(vault: &Vault, path: &str) -> Result<PublishSource, Refused> {
    if in_templates(path) {
        return Err(refuse("A template is never put on the web".to_owned()));
    }
    let file = crate::deck::read_deck(vault, path).map_err(|err| match err {
        Error::NotFound(path) => Refused::Missing(path),
        other => Refused::Other(other),
    })?;
    let title = crate::deck::title_at(vault, path);
    let whole: Value = serde_json::from_str(&file.text).unwrap_or_default();
    Ok(PublishSource {
        kind: PublishKind::Deck,
        path: path.to_owned(),
        title: title.clone(),
        pages: vec![SourcePage {
            path: path.to_owned(),
            title,
            language: language_of(whole.pointer("/present/language")),
            mark: file.hash,
            ..SourcePage::default()
        }],
        ..PublishSource::default()
    })
}

/// The pages for `ask` and the notes that stay, without slugs.
fn pages(vault: &Vault, tree: &Tree, ask: &PublishAsk) -> Result<PublishSource, Refused> {
    let missing = || Refused::Missing(ask.path.clone());
    let root = *tree.by_path.get(ask.path.as_str()).ok_or_else(missing)?;
    if never(root) {
        return Err(refuse(format!(
            "“{}” is a chat or a template, which is never put on the web",
            root.title
        )));
    }
    if ask.kind == PublishKind::Project && folder_of_page(&root.path).is_none() {
        return Err(refuse(format!("“{}” is not a project", root.title)));
    }
    let mut out = PublishSource {
        kind: ask.kind,
        path: root.path.clone(),
        ..PublishSource::default()
    };
    let usual = vault_language(vault);
    for (n, note) in tree.belongs(ask, root).into_iter().enumerate() {
        let why = if n == 0 {
            None
        } else if let Some(why) = stays_by_kind(note) {
            Some(why)
        } else {
            ask.skip.contains(&note.path).then_some(LeftOutWhy::Skipped)
        };
        let read = why.map_or_else(|| readable(vault, &note.path), Err);
        match read {
            Ok(file) => out.pages.push(source_page(file, usual.as_deref())),
            Err(why) if n == 0 => {
                return Err(match why {
                    LeftOutWhy::Locked => Refused::Locked(note.title.clone()),
                    _ if !vault.exists(&note.path) => missing(),
                    _ => refuse(format!(
                        "The properties at the top of “{}” cannot be read, so it stays in the vault. Mend them first to publish it",
                        note.title
                    )),
                });
            }
            Err(why) => out.left_out.push(LeftOut {
                path: note.path.clone(),
                title: note.title.clone(),
                why,
            }),
        }
    }
    let going: HashSet<String> = out.pages.iter().map(|page| page.path.clone()).collect();
    for page in out.pages.iter_mut().skip(1) {
        page.parent = tree
            .by_path
            .get(page.path.as_str())
            .and_then(|note| tree.above(note))
            .map(|above| above.path.clone())
            .filter(|above| going.contains(above));
    }
    out.title = out.pages[0].title.clone();
    Ok(out)
}

/// The item published before that `source` is. A page with pages inside it is
/// a project, so what went out as the one may go out as the other.
pub(crate) fn item_of<'a>(source: &PublishSource, items: &'a [Item]) -> Option<&'a Item> {
    let root = source.pages.first()?;
    items.iter().find(|item| {
        let first = item.pages.first().map(|page| ItemPage {
            path: item.path.clone(),
            ..page.clone()
        });
        (item.kind == PublishKind::Deck) == (source.kind == PublishKind::Deck)
            && slugs::paired(first.as_slice(), &[(root.id.as_deref(), &root.path)])[0].is_some()
    })
}

/// Which page of `item` each page of `source` was.
pub(crate) fn were(source: &PublishSource, item: &Item) -> Vec<Option<usize>> {
    let pages: Vec<_> = source
        .pages
        .iter()
        .map(|page| (page.id.as_deref(), page.path.as_str()))
        .collect();
    slugs::paired(&item.pages, &pages)
}

/// Gives the item and its pages their folders: the ones they had, or new ones
/// that nothing on the site has. The names of pages that stay in the vault
/// play no part, so no folder tells that they are there.
fn place(source: &mut PublishSource, items: &[Item]) {
    let before = item_of(source, items);
    source.slug = match before {
        Some(item) => item.slug.clone(),
        None => {
            let mut taken = items.iter().map(|item| item.slug.to_lowercase()).collect();
            slugs::free(&source.title, &mut taken)
        }
    };
    let had = before.map(|item| were(source, item));
    let old = before.map_or(&[][..], |item| &item.pages);
    let mut taken = old.iter().map(|page| page.slug.to_lowercase()).collect();
    for (n, page) in source.pages.iter_mut().enumerate().skip(1) {
        let kept = had
            .as_ref()
            .and_then(|had| had[n])
            .map(|at| old[at].slug.clone())
            .filter(|slug| !slug.is_empty());
        page.slug = kept.unwrap_or_else(|| slugs::free(&page.title, &mut taken));
    }
}

/// What would go out for `ask`; `items` are the ones published before.
pub(crate) fn gather(
    vault: &Vault,
    tree: &Tree,
    ask: &PublishAsk,
    items: &[Item],
) -> Result<PublishSource, Refused> {
    let mut source = match ask.kind {
        PublishKind::Deck => deck(vault, &ask.path)?,
        PublishKind::Page | PublishKind::Project => pages(vault, tree, ask)?,
    };
    place(&mut source, items);
    Ok(source)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn a_lock_holds_unless_it_plainly_says_no() {
        for no in [json!(null), json!(false), json!("no"), json!(" False ")] {
            assert!(!keeps_here(Some(&no)), "{no}");
        }
        assert!(!keeps_here(None));
        for yes in [
            json!(true),
            json!("yes"),
            json!(1),
            json!(["true"]),
            json!("on"),
        ] {
            assert!(keeps_here(Some(&yes)), "{yes}");
        }
    }

    #[test]
    fn frontmatter_that_nothing_closes_is_told_from_a_rule() {
        assert!(unclosed("---\nid: X\nlocked: true\nSecret"));
        assert!(unclosed("---\n\ntags:\n  - a\n"));
        assert!(!unclosed("---\nJust words under a rule\n"));
        assert!(!unclosed("Words\n---\nid: X\n"));
    }
}
