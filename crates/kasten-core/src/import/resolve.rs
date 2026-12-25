//! What a link in an imported note points at, found as Obsidian finds it:
//! by path, or by name anywhere (the nearest when several share it). Links
//! to notes become `[[Title]]` links, links to files point at where the
//! files went; links to nothing imported stay as they were. A link to one
//! block of a note (`[[Note#^id]]`) becomes a link to the note that shows the
//! block's words.

use std::collections::{HashMap, HashSet};

use super::compose::composed;
use super::markdown::{Link, link_path, percent_decode, relative, rewrite_links, wiki_link};
use super::plan::Note;

/// Where something linked is now.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum Target {
    /// A note, by its title.
    Note(String),
    /// A file, by its vault path.
    File(String),
    /// A whiteboard, by its vault path.
    Board(String),
}

#[derive(Debug, Default)]
pub(crate) struct Resolver {
    /// By path in the source, lowercase: notes without `.md`, files with
    /// their extension.
    by_path: HashMap<String, Target>,
    /// By name, lowercase, the same way; each with its path in the source.
    by_name: HashMap<String, Vec<(String, Target)>>,
    /// By Notion's page id, for links to `notion.so` addresses.
    by_id: HashMap<String, Target>,
    /// The bare names that notes from other kinds of file have, which a
    /// Markdown note may take.
    second: HashSet<String>,
    /// By another name a note goes by, lowercase.
    by_alias: HashMap<String, Target>,
    /// The words of the blocks something links to, by the note's title and
    /// the block's id, both lowercase.
    blocks: HashMap<(String, String), String>,
}

fn without_md(path: &str) -> &str {
    let lower = path.to_lowercase();
    if lower.ends_with(".md") {
        &path[..path.len() - 3]
    } else {
        path
    }
}

/// Names are the same in any case, and however their accents are written.
fn lowered(name: &str) -> String {
    composed(name).to_lowercase()
}

fn name_of(path: &str) -> &str {
    path.rsplit('/').next().unwrap_or(path)
}

fn folder_of(path: &str) -> &str {
    path.rsplit_once('/').map_or("", |(dir, _)| dir)
}

/// `folder/rel` with `.` and `..` worked out; None above the top.
fn join(folder: &str, rel: &str) -> Option<String> {
    let mut parts: Vec<&str> = folder.split('/').filter(|p| !p.is_empty()).collect();
    for part in rel.split('/') {
        match part {
            "" | "." => {}
            ".." => {
                parts.pop()?;
            }
            part => parts.push(part),
        }
    }
    Some(parts.join("/"))
}

impl Resolver {
    fn add(&mut self, key: &str, target: Target) {
        let key = lowered(key);
        self.by_name
            .entry(name_of(&key).to_owned())
            .or_default()
            .push((key.clone(), target.clone()));
        self.by_path.insert(key, target);
    }

    /// A note at `rel` in the source (with `.md`), linked by `title`.
    pub fn add_note(&mut self, rel: &str, title: &str) {
        self.add(without_md(rel), Target::Note(title.to_owned()));
    }

    /// A note from a file of any kind. One that does not end in `.md` is
    /// linked with its ending (`data.txt`); by its bare name only when no
    /// other note has that.
    pub fn add_named(&mut self, note: &Note, title: &str) {
        let target = Target::Note(title.to_owned());
        let ending = note.key.strip_prefix(&note.place).unwrap_or("");
        let other = ending.starts_with('.')
            && !ending.contains([' ', '/'])
            && !ending.eq_ignore_ascii_case(".md");
        if other {
            self.add(&note.key, target.clone());
        }
        self.bare(&note.place, target, !other);
    }

    /// Adds a note by its bare name. A Markdown note (`first`) takes it from
    /// one of another kind.
    fn bare(&mut self, place: &str, target: Target, first: bool) {
        let key = place.to_lowercase();
        if first {
            if self.second.remove(&key)
                && let Some(named) = self.by_name.get_mut(name_of(&key))
            {
                named.retain(|(path, _)| *path != key);
            }
        } else if self.by_path.contains_key(&key) {
            return;
        } else {
            self.second.insert(key);
        }
        self.add(place, target);
    }

    /// A file at `rel` in the source, now at `path` in the vault.
    pub fn add_file(&mut self, rel: &str, path: &str) {
        let target = Target::File(path.to_owned());
        // `[[sketch.excalidraw]]` is `sketch.excalidraw.md`, which is no page here.
        if without_md(rel) != rel {
            self.add(without_md(rel), target.clone());
        }
        self.add(rel, target);
    }

    /// A canvas at `rel` in the source, now the board at `path`.
    pub fn add_board(&mut self, rel: &str, path: &str) {
        self.add(rel, Target::Board(path.to_owned()));
    }

    /// Where each file and board went, by its path in the source (lowercase).
    pub fn moved_files(&self) -> HashMap<String, String> {
        self.by_path
            .iter()
            .filter_map(|(rel, target)| match target {
                Target::File(path) | Target::Board(path) => Some((rel.clone(), path.clone())),
                Target::Note(_) => None,
            })
            .collect()
    }

    /// Another name for a note; a note really called that goes first.
    pub fn add_alias(&mut self, alias: &str, title: &str) {
        self.by_alias
            .entry(lowered(alias.trim()))
            .or_insert_with(|| Target::Note(title.to_owned()));
    }

    /// The words of the block `id` in the note `title`.
    pub fn add_block(&mut self, title: &str, id: &str, words: &str) {
        self.blocks
            .insert((title.to_lowercase(), id.to_lowercase()), words.to_owned());
    }

    fn block(&self, title: &str, heading: Option<&str>) -> Option<&str> {
        let id = heading?.strip_prefix('^')?;
        self.blocks
            .get(&(title.to_lowercase(), id.to_lowercase()))
            .map(String::as_str)
    }

    /// A Notion page, by its 32-digit id.
    pub fn add_id(&mut self, id: &str, title: &str) {
        self.by_id
            .insert(id.to_lowercase(), Target::Note(title.to_owned()));
    }

    /// A page linked by its `notion.so` address.
    fn address(&self, destination: &str) -> Option<&Target> {
        let path = destination.split(['?', '#']).next()?;
        if !path.contains("notion.so/") && !path.contains("notion.site/") {
            return None;
        }
        let last = path.trim_end_matches('/').rsplit(['/', '-']).next()?;
        self.by_id.get(&last.to_lowercase())
    }

    /// The nearest of several with one name: in `folder`, else the shortest path.
    fn nearest(&self, name: &str, folder: &str) -> Option<&Target> {
        let found = self.by_name.get(name)?;
        let folder = folder.to_lowercase();
        found
            .iter()
            .min_by_key(|(path, _)| (folder_of(path) != folder, path.len(), path.clone()))
            .map(|(_, target)| target)
    }

    /// `[[target]]` written in a note in `folder`.
    pub fn wiki(&self, target: &str, folder: &str) -> Option<&Target> {
        let target = target
            .trim()
            .trim_start_matches("./")
            .trim_start_matches('/');
        if target.is_empty() {
            return None;
        }
        let key = lowered(without_md(target));
        if key.contains('/') {
            return self
                .by_path
                .get(&key)
                .or_else(|| join(&folder.to_lowercase(), &key).and_then(|k| self.by_path.get(&k)))
                .or_else(|| self.by_alias.get(&key));
        }
        self.nearest(&key, folder)
            .or_else(|| self.by_alias.get(&key))
    }

    /// `[text](destination)` written in a note in `folder`; the
    /// destination without its `#fragment`.
    pub fn markdown(&self, destination: &str, folder: &str) -> Option<&Target> {
        let decoded = percent_decode(destination.trim());
        let key = lowered(without_md(&decoded));
        if let Some(absolute) = key.strip_prefix('/') {
            return self.by_path.get(absolute);
        }
        join(&folder.to_lowercase(), &key)
            .and_then(|k| self.by_path.get(&k))
            .or_else(|| self.by_path.get(&key))
            .or_else(|| self.nearest(name_of(&key), folder))
    }
}

/// Whether a destination leaves the vault: `https:`, `mailto:`, `obsidian:`…
fn external(destination: &str) -> bool {
    let scheme = destination.split(':').next().unwrap_or("");
    destination.contains(':')
        && !scheme.is_empty()
        && scheme.len() > 1
        && scheme
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || "+.-".contains(c))
}

pub(crate) fn is_image(path: &str) -> bool {
    let ext = path.rsplit_once('.').map(|(_, e)| e.to_lowercase());
    matches!(
        ext.as_deref(),
        Some("png" | "jpg" | "jpeg" | "gif" | "webp" | "svg" | "bmp" | "avif")
    )
}

/// Obsidian's `|300` or `|300x200` after an image: a size, not a caption.
fn is_size(alias: &str) -> bool {
    let alias = alias.trim();
    !alias.is_empty()
        && alias
            .split('x')
            .all(|n| !n.is_empty() && n.chars().all(|c| c.is_ascii_digit()))
}

fn stem(path: &str) -> &str {
    let name = name_of(path);
    name.rsplit_once('.').map_or(name, |(s, _)| s)
}

/// A link to a note, keeping what it showed: the alias, or the words it
/// was written with when they are not the title.
fn to_note(
    embed: bool,
    title: &str,
    heading: Option<&str>,
    written: &str,
    alias: Option<&str>,
    pipe: bool,
) -> String {
    let shown = alias.map(str::to_owned).or_else(|| {
        let written = written.trim();
        let title = title.to_lowercase();
        let same = |words: &str| without_md(words).to_lowercase() == title;
        // What is shown whole has no words of its own.
        (!embed && !same(written) && !same(name_of(written))).then(|| written.to_owned())
    });
    wiki_link(embed, title, heading, shown.as_deref(), pipe)
}

/// A link to one block of a note: to the note, showing the block's words.
fn to_block(
    resolver: &Resolver,
    note: &str,
    heading: Option<&str>,
    alias: Option<&str>,
    escaped_pipe: bool,
) -> Option<String> {
    let words = resolver.block(note, heading)?;
    Some(wiki_link(
        false,
        note,
        None,
        Some(alias.unwrap_or(words)),
        escaped_pipe,
    ))
}

/// The heading a link names, without the ones it is under.
fn last_heading(heading: &str) -> &str {
    heading
        .rsplit('#')
        .find(|h| !h.trim().is_empty())
        .unwrap_or(heading)
}

/// A link that opens a whiteboard.
fn board_link(path: &str) -> String {
    format!("kasten:board/{}", link_path(path))
}

/// `#page=3` after a PDF, as a link that opens it there.
fn pdf_page(path: &str, fragment: Option<&str>) -> Option<String> {
    let page = fragment?.strip_prefix("page=")?;
    let page: String = page.chars().take_while(char::is_ascii_digit).collect();
    (path.starts_with("sources/") && !page.is_empty())
        .then(|| format!("kasten:pdf/{}?page={page}", link_path(path)))
}

/// `body`, for the note called `title` that will be at vault path `at` and
/// was in `folder` of the source, with its links pointing where things went.
pub(crate) fn rewrite_body(
    body: &str,
    at: &str,
    title: Option<&str>,
    folder: &str,
    resolver: &Resolver,
) -> String {
    rewrite_links(body, |link| match link {
        Link::Wiki {
            embed,
            target,
            heading,
            alias,
            escaped_pipe,
        } => {
            // `[[#Heading]]`: a place in the note itself.
            let here = title.filter(|_| target.trim().is_empty());
            let itself = here.map(|t| Target::Note(t.to_owned()));
            let found = itself.as_ref().or_else(|| resolver.wiki(target, folder))?;
            match found {
                Target::Note(note) => to_block(
                    resolver,
                    note,
                    heading.as_deref(),
                    alias.as_deref(),
                    *escaped_pipe,
                )
                .or_else(|| {
                    let heading = heading.as_deref().map(last_heading);
                    let shown = match (here, heading) {
                        (Some(_), Some(heading)) => Some(alias.as_deref().unwrap_or(heading)),
                        _ => alias.as_deref(),
                    };
                    Some(to_note(*embed, note, heading, target, shown, *escaped_pipe))
                }),
                Target::Board(path) if *embed => Some(format!("![[{path}]]")),
                Target::Board(path) => {
                    let name = alias.as_deref().unwrap_or(stem(target.trim()));
                    Some(format!("[{name}]({})", board_link(path)))
                }
                Target::File(path) => {
                    let url =
                        pdf_page(path, heading.as_deref()).unwrap_or_else(|| relative(at, path));
                    let caption = alias.as_deref().filter(|a| !is_size(a));
                    if *embed && is_image(path) {
                        Some(format!("![{}]({url})", caption.unwrap_or(stem(path))))
                    } else {
                        let name = name_of(target.trim());
                        Some(format!("[{}]({url})", caption.unwrap_or(name)))
                    }
                }
            }
        }
        Link::Markdown {
            image,
            text,
            destination,
            title: hover,
        } => {
            let alias = |note: &str| {
                (!text.eq_ignore_ascii_case(note) && !text.is_empty()).then_some(text.as_str())
            };
            if external(destination) {
                return match resolver.address(destination)? {
                    Target::Note(note) => Some(wiki_link(*image, note, None, alias(note), false)),
                    _ => None,
                };
            }
            let (path, fragment) = destination.split_once('#').unwrap_or((destination, ""));
            if path.is_empty() {
                return None;
            }
            let heading = (!fragment.is_empty()).then(|| percent_decode(fragment));
            match resolver.markdown(path, folder)? {
                Target::Note(note) => {
                    to_block(resolver, note, heading.as_deref(), alias(note), false).or_else(|| {
                        let heading = heading.as_deref().map(last_heading);
                        Some(wiki_link(*image, note, heading, alias(note), false))
                    })
                }
                Target::Board(board) => Some(format!("[{text}]({})", board_link(board))),
                Target::File(file) => {
                    let bang = if *image { "!" } else { "" };
                    let hover = hover
                        .as_deref()
                        .map(|t| format!(" {t}"))
                        .unwrap_or_default();
                    let url =
                        pdf_page(file, heading.as_deref()).unwrap_or_else(|| relative(at, file));
                    Some(format!("{bang}[{text}]({url}{hover})"))
                }
            }
        }
    })
}
