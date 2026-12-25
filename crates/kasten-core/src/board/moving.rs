//! Renaming, moving and copying a board. Its title is kept in the file and
//! gives the file its name, so both change; what names the board elsewhere
//! (links and embeds in pages, cards and words on boards, addresses in
//! decks) follows, all of it or nothing.

use std::collections::HashSet;
use std::fs;
use std::path::Path;

use serde::Serialize;

use super::files::{board_file, board_text, checked_title};
use super::view::board_title;
use super::{Canvas, field};
use crate::diagrams::retarget_with;
use crate::error::Result;
use crate::frontmatter::{join, split};
use crate::import::percent_decode;
use crate::ops::{eol_of, free_file, kind_folder};
use crate::rollback::Rollback;
use crate::slug::slugify;
use crate::vault::Vault;

const EXT: &str = ".canvas";
/// How an address names a board: `kasten:board/<path>?node=<id>`.
const ADDRESS: &str = "kasten:board/";

/// What a rename or a move did: where the board is now, the move of its file
/// (none when only its title changed), and the files rewritten to keep going to it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BoardMoved {
    pub path: String,
    pub moves: Vec<(String, String)>,
    pub relinked: Vec<String>,
}

fn name_of(path: &str) -> &str {
    path.rsplit('/').next().unwrap_or(path)
}

fn folder_of(path: &str) -> &str {
    path.rsplit_once('/').map_or("", |(folder, _)| folder)
}

fn stem_of(path: &str) -> &str {
    name_of(path).strip_suffix(EXT).unwrap_or(name_of(path))
}

/// The other boards, by path and title.
fn others(vault: &Vault, path: &str) -> Result<Vec<(String, String)>> {
    let mut out = Vec::new();
    for file in vault.files(EXT)? {
        if file.path == path {
            continue;
        }
        let canvas = board_text(vault, &file.path)
            .ok()
            .and_then(|text| Canvas::parse(&text).ok());
        let title = board_title(&file.path, canvas.as_ref());
        out.push((file.path, title));
    }
    Ok(out)
}

/// How links and addresses may name the board at `path`: its file's name,
/// its title with the ending, and the name as an address writes it.
pub(crate) fn names_in_links(vault: &Vault, path: &str) -> Result<Vec<String>> {
    let canvas = Canvas::parse(&board_text(vault, path)?).ok();
    let name = name_of(path);
    let mut names = vec![
        name.to_owned(),
        format!("{}{EXT}", board_title(path, canvas.as_ref())),
        encoded(name),
    ];
    names.dedup();
    Ok(names)
}

/// The title of a board with a locked node whose own words or address have
/// one of `names` in them. A locked card for the board is no words: it goes
/// on showing the same board.
pub(crate) fn locked_words_naming(vault: &Vault, names: &[String]) -> Result<Option<String>> {
    let lower: Vec<String> = names.iter().map(|name| name.to_lowercase()).collect();
    for board in vault.files(EXT)? {
        let Ok(canvas) = board_text(vault, &board.path).and_then(|text| Canvas::parse(&text))
        else {
            continue;
        };
        let locked: HashSet<String> = canvas.locked_nodes().into_iter().collect();
        let held = canvas.nodes().iter().any(|node| {
            if !field(node, "id").is_some_and(|id| locked.contains(id)) {
                return false;
            }
            ["text", "url"]
                .iter()
                .filter_map(|key| field(node, key))
                .map(str::to_lowercase)
                .any(|words| lower.iter().any(|name| words.contains(name)))
        });
        if held {
            return Ok(Some(board_title(&board.path, Some(&canvas))));
        }
    }
    Ok(None)
}

/// The names a board had and has, and how a link says each.
struct Names {
    old: String,
    new: String,
    /// What a link without a folder may have called it: its file's name, and
    /// its title with the ending. Only names no other board has.
    bare: Vec<String>,
    /// What such a link says now: the file's name, or the whole path when
    /// another board has that name.
    short: String,
}

impl Names {
    fn new(old: (&str, &str), new: &str, others: &[(String, String)]) -> Names {
        let (old_path, old_title) = old;
        let same = |a: &str, b: &str| a.to_lowercase() == b.to_lowercase();
        // A link by a name means the board with that file name or that title.
        let mine = |name: &str| {
            !others.iter().any(|(path, title)| {
                same(name_of(path), name) || same(&format!("{title}{EXT}"), name)
            })
        };
        let bare = [name_of(old_path).to_owned(), format!("{old_title}{EXT}")]
            .into_iter()
            .filter(|name| mine(name))
            .collect();
        let short = if mine(name_of(new)) {
            name_of(new)
        } else {
            new
        };
        Names {
            old: old_path.to_owned(),
            new: new.to_owned(),
            bare,
            short: short.to_owned(),
        }
    }

    /// `text` with its links, embeds and addresses going to the board where
    /// it is now, or None when none named it.
    fn follow(&self, text: &str) -> Option<String> {
        let linked = retarget_with(text, |target| {
            if target == self.old {
                Some(self.new.clone())
            } else {
                self.bare
                    .iter()
                    .any(|name| name.to_lowercase() == target.to_lowercase())
                    .then(|| self.short.clone())
            }
        });
        let addressed = self.follow_addresses(linked.as_deref().unwrap_or(text));
        addressed.or(linked).filter(|after| after != text)
    }

    fn follow_addresses(&self, text: &str) -> Option<String> {
        if self.old == self.new {
            return None;
        }
        let mut out = String::with_capacity(text.len() + 16);
        let mut copied = 0;
        let mut from = 0;
        while let Some(found) = text[from..].find(ADDRESS) {
            let start = from + found + ADDRESS.len();
            let end = text[start..]
                .find(|c: char| {
                    c.is_whitespace()
                        || matches!(c, '?' | '#' | ')' | '>' | '"' | '\'' | '\\' | ']' | '|')
                })
                .map_or(text.len(), |at| start + at);
            from = end;
            if percent_decode(&text[start..end]) == self.old {
                out.push_str(&text[copied..start]);
                out.push_str(&encoded(&self.new));
                copied = end;
            }
        }
        (copied > 0).then(|| {
            out.push_str(&text[copied..]);
            out
        })
    }
}

/// A path as an address writes it: no space, bracket or letter of another
/// script is left bare.
fn encoded(path: &str) -> String {
    let mut out = String::with_capacity(path.len());
    for byte in path.bytes() {
        if byte.is_ascii_alphanumeric() || matches!(byte, b'/' | b'-' | b'_' | b'.' | b'~') {
            out.push(char::from(byte));
        } else {
            out.push_str(&format!("%{byte:02X}"));
        }
    }
    out
}

/// Rewrites every page, board and deck that named the board; returns the
/// files written, each noted in `done`.
fn relink(vault: &Vault, names: &Names, done: &mut Rollback) -> Result<Vec<String>> {
    let mut written = Vec::new();
    for note in vault.files(".md")? {
        let Ok(file) = vault.path_of(&note.path) else {
            continue;
        };
        let Ok(text) = fs::read_to_string(&file) else {
            continue;
        };
        // Every way to name a board has its ending in it: most pages are passed over at once.
        if !text.to_ascii_lowercase().contains(EXT) {
            continue;
        }
        let parts = split(&text);
        if let Some(body) = names.follow(parts.body) {
            let after = join(parts.prefix, &body, eol_of(&text));
            done.write(&file, after.as_bytes(), Some(text.into_bytes()))?;
            written.push(note.path);
        }
    }
    let moves = [(names.old.clone(), names.new.clone())];
    for board in vault.files(EXT)? {
        let Ok(text) = board_text(vault, &board.path) else {
            continue;
        };
        let Ok(mut canvas) = Canvas::parse(&text) else {
            continue;
        };
        if canvas.relink(&moves) + canvas.follow_words(names) > 0 {
            let file = board_file(vault, &board.path)?;
            done.write(&file, canvas.to_text().as_bytes(), Some(text.into_bytes()))?;
            written.push(board.path);
        }
    }
    for deck in vault.files(".deck")? {
        let Ok(file) = vault.file_of(&deck.path, &[".deck"]) else {
            continue;
        };
        let Ok(text) = fs::read_to_string(&file) else {
            continue;
        };
        if let Some(after) = names.follow_addresses(&text) {
            done.write(&file, after.as_bytes(), Some(text.into_bytes()))?;
            written.push(deck.path);
        }
    }
    Ok(written)
}

impl Canvas {
    /// Links in the words on this board, and its web cards' addresses, that
    /// named another board follow it. Returns how many things changed.
    fn follow_words(&mut self, names: &Names) -> usize {
        let mut changed = 0;
        for node in self.list_mut("nodes") {
            let key = match field(node, "type") {
                Some("text") => "text",
                Some("link") => "url",
                _ => continue,
            };
            if let Some(after) = field(node, key).and_then(|words| names.follow(words)) {
                node[key] = after.into();
                changed += 1;
            }
        }
        changed
    }

    pub(super) fn set_title(&mut self, title: &str) -> Result<()> {
        self.extras_mut()?.insert("title".to_owned(), title.into());
        Ok(())
    }
}

/// Runs `step` with a fresh rollback and puts back what it did if it fails.
fn whole<T>(step: impl FnOnce(&mut Rollback) -> Result<T>) -> Result<T> {
    let mut done = Rollback::default();
    let result = step(&mut done);
    if result.is_err() {
        done.put_back();
    }
    result
}

fn write_title(file: &Path, canvas: &mut Canvas, title: &str, done: &mut Rollback) -> Result<()> {
    let before = fs::read(file)?;
    canvas.set_title(title)?;
    done.write(file, canvas.to_text().as_bytes(), Some(before))?;
    Ok(())
}

/// Gives the board at `path` a new title. Its file takes the name the title
/// makes, in the same folder, numbered when that is taken; one that would be
/// named the same stays where it is.
pub fn rename_board(vault: &Vault, path: &str, title: &str) -> Result<BoardMoved> {
    let title = checked_title(title)?;
    let mut canvas = Canvas::parse(&board_text(vault, path)?)?;
    let was = board_title(path, Some(&canvas));
    if was == title {
        return Ok(unmoved(path));
    }
    let stem = slugify(title);
    let dir = folder_of(path);
    let target = if keeps_name(stem_of(path), &stem) {
        path.to_owned()
    } else {
        free_file(vault, dir, &stem, EXT)
    };
    let names = Names::new((path, &was), &target, &others(vault, path)?);
    whole(|done| {
        let file = board_file(vault, &target)?;
        let mut moves = Vec::new();
        if target != path {
            done.rename(&board_file(vault, path)?, &file)?;
            moves.push((path.to_owned(), target.clone()));
        }
        write_title(&file, &mut canvas, title, done)?;
        let relinked = relink(vault, &names, done)?;
        Ok(BoardMoved {
            path: target,
            moves,
            relinked,
        })
    })
}

/// Whether a file called `now` is already named by `stem`, with a number
/// when another had the name first.
fn keeps_name(now: &str, stem: &str) -> bool {
    let now = now.to_lowercase();
    now == stem
        || now
            .strip_prefix(stem)
            .and_then(|rest| rest.strip_prefix('-'))
            .is_some_and(|n| !n.is_empty() && n.len() < 4 && n.bytes().all(|b| b.is_ascii_digit()))
}

fn unmoved(path: &str) -> BoardMoved {
    BoardMoved {
        path: path.to_owned(),
        moves: Vec::new(),
        relinked: Vec::new(),
    }
}

/// Moves the board at `path` into `project` (a folder under `projects/`) or,
/// with None, into the library, keeping its name where it is free.
pub fn move_board(vault: &Vault, path: &str, project: Option<&str>) -> Result<BoardMoved> {
    let dir = kind_folder(vault, project, "boards")?;
    let text = board_text(vault, path)?;
    if folder_of(path) == dir {
        return Ok(unmoved(path));
    }
    let target = free_file(vault, &dir, stem_of(path), EXT);
    let mut canvas = Canvas::parse(&text)?;
    let title = board_title(path, Some(&canvas));
    let names = Names::new((path, &title), &target, &others(vault, path)?);
    whole(|done| {
        let file = board_file(vault, &target)?;
        done.rename(&board_file(vault, path)?, &file)?;
        // A board named only by its file keeps its title when the name was taken there.
        if board_title(&target, Some(&canvas)) != title {
            write_title(&file, &mut canvas, &title, done)?;
        }
        let relinked = relink(vault, &names, done)?;
        Ok(BoardMoved {
            path: target.clone(),
            moves: vec![(path.to_owned(), target.clone())],
            relinked,
        })
    })
}

/// Copies the board at `path` beside itself as “… copy”. A copy of a page's
/// mind map is a board of its own: it does not follow the page.
pub fn duplicate_board(vault: &Vault, path: &str) -> Result<String> {
    let mut canvas = Canvas::parse(&board_text(vault, path)?)?;
    let title = board_title(path, Some(&canvas));
    let taken: HashSet<String> = others(vault, path)?
        .into_iter()
        .map(|(_, title)| title.to_lowercase())
        .collect();
    let copy = (1..)
        .map(|n| match n {
            1 => format!("{title} copy"),
            n => format!("{title} copy {n}"),
        })
        .find(|title| !taken.contains(&title.to_lowercase()))
        .unwrap_or_else(|| title.clone());
    canvas.set_title(&copy)?;
    canvas.set_source(None)?;
    let target = free_file(vault, folder_of(path), &slugify(&copy), EXT);
    crate::atomic::create_atomic(&board_file(vault, &target)?, canvas.to_text().as_bytes())?;
    Ok(target)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn names(old: &str, title: &str, new: &str, others: &[(&str, &str)]) -> Names {
        let others: Vec<(String, String)> = others
            .iter()
            .map(|(path, title)| ((*path).to_owned(), (*title).to_owned()))
            .collect();
        Names::new((old, title), new, &others)
    }

    #[test]
    fn every_way_to_name_a_board_follows_it() {
        let n = names(
            "library/trip-ideas.canvas",
            "Trip ideas",
            "projects/trip/boards/über.canvas",
            &[],
        );
        let text = "![[trip-ideas.canvas]] ![[library/trip-ideas.canvas|the map]] [[Trip ideas.canvas]]\n[a](kasten:board/library/trip-ideas.canvas?node=n1) `![[trip-ideas.canvas]]` [[Trip ideas]]";
        assert_eq!(
            n.follow(text).unwrap(),
            "![[über.canvas]] ![[projects/trip/boards/über.canvas|the map]] [[über.canvas]]\n[a](kasten:board/projects/trip/boards/%C3%BCber.canvas?node=n1) `![[trip-ideas.canvas]]` [[Trip ideas]]"
        );
        assert_eq!(n.follow("[[other.canvas]]"), None);
    }

    #[test]
    fn a_name_two_boards_share_is_not_claimed_and_a_new_one_says_where() {
        let shared = names(
            "library/map.canvas",
            "Map",
            "library/plan.canvas",
            &[("projects/a/boards/map.canvas", "Other")],
        );
        assert_eq!(shared.follow("[[map.canvas]]"), None);
        let clash = names(
            "library/map.canvas",
            "Map",
            "library/plan.canvas",
            &[("projects/a/boards/plan.canvas", "Plan A")],
        );
        assert_eq!(
            clash.follow("[[map.canvas]]").unwrap(),
            "[[library/plan.canvas]]"
        );
    }

    #[test]
    fn a_numbered_name_is_kept_for_the_same_title() {
        assert!(keeps_name("trip-2", "trip") && keeps_name("Trip", "trip"));
        assert!(!keeps_name("trip-2026", "trip") && !keeps_name("trip-plan", "trip"));
        assert!(!keeps_name("trip", "trip-2"));
    }
}
