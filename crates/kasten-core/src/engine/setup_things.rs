//! The whiteboards, decks and diagrams a saved setup keeps beside its pages.
//! In the setup's folder each is `boards/<name>.canvas.txt`,
//! `decks/<name>.deck.txt` or `diagrams/<name>.drawio.txt` (its picture
//! `….drawio.svg.txt` with it): with that ending no list of the vault's own
//! boards, decks and diagrams takes one for a file of the person's. A board and
//! a deck are kept with the project's name and folder as placeholders, a
//! deck's id too; a diagram byte for byte, since its picture carries the hash
//! of its source. Links between what is kept lead to the copies in the new
//! project; links to anything else, web addresses and code stay as they are.

use std::fs;

use serde::Serialize;
use serde_json::Value;

use super::Kasten;
use super::setup_skeleton::{SHORTEST_NAME, no_placeholders};
use crate::assets::refs::resolve_link;
use crate::board::Canvas;
use crate::bundle::rewrite;
use crate::deck;
use crate::diagrams;
use crate::error::{Error, Result};
use crate::frontmatter::{join, split};
use crate::import::{Link, relative, rewrite_links};
use crate::ops::eol_of;
use crate::trash::naming::Places;
use crate::vault::Vault;

/// What a file in a setup's folder ends in after its own ending.
pub(super) const HELD: &str = ".txt";
/// The most whiteboards, decks and diagrams a setup keeps together.
pub(super) const MAX_THINGS: usize = 40;
/// The most one of them may hold, in bytes.
pub(super) const MAX_THING_BYTES: usize = 2 << 20;
/// The most all of them may hold, in bytes.
pub(super) const MAX_THINGS_BYTES: usize = 8 << 20;
/// Stands for the new project's folder while links are rewritten: braces in a
/// path would be written as percent codes.
const FOLDER: &str = "kasten-setup-project";

/// One of the three kinds.
#[derive(Debug, PartialEq, Eq)]
pub(super) struct ThingKind {
    /// What the app calls it.
    pub kind: &'static str,
    pub word: &'static str,
    pub words: &'static str,
    /// Its key in the manifest, and its folder in the setup and in the project.
    pub folder: &'static str,
    pub ext: &'static str,
}

pub(super) const KINDS: [ThingKind; 3] = [
    ThingKind {
        kind: "board",
        word: "whiteboard",
        words: "whiteboards",
        folder: "boards",
        ext: ".canvas",
    },
    ThingKind {
        kind: "deck",
        word: "deck",
        words: "decks",
        folder: "decks",
        ext: ".deck",
    },
    ThingKind {
        kind: "diagram",
        word: "diagram",
        words: "diagrams",
        folder: "diagrams",
        ext: diagrams::EXT,
    },
];

/// Which kind the file at `path` is, by its ending.
pub(super) fn kind_of(path: &str) -> Option<&'static ThingKind> {
    KINDS.iter().find(|k| path.ends_with(k.ext))
}

/// A whiteboard, deck or diagram the dialog offers to keep.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SetupThing {
    pub path: String,
    pub title: String,
    /// `board`, `deck` or `diagram`.
    pub kind: &'static str,
    /// Ticked to start with: directly in the project or in one of its own folders.
    pub included: bool,
}

/// Where each kept file was and where it goes, for links between them.
#[derive(Default)]
pub(super) struct Kept {
    /// Vault path, and path in the new project.
    moves: Vec<(String, String)>,
    /// Each kept page's id with the placeholder that stands for it.
    ids: Vec<(String, String)>,
}

impl Kept {
    /// Notes that the file at `path` is kept as `rel`.
    pub fn file(&mut self, path: &str, rel: &str) {
        let new = format!("projects/{FOLDER}/{rel}");
        // A page or a slide may show a diagram by its picture, which goes along.
        if path.ends_with(diagrams::EXT) {
            self.moves
                .push((diagrams::sidecar_of(path), diagrams::sidecar_of(&new)));
        }
        self.moves.push((path.to_owned(), new));
    }

    /// Notes the id of a kept page, `key` in the placeholder.
    pub fn id(&mut self, id: &str, key: &str) {
        self.ids.push((id.to_owned(), format!("{{{{id:{key}}}}}")));
    }

    /// Where the kept files are in the new project. A board, a deck or a
    /// diagram is known by its bare name too, and then gets its whole path:
    /// the original keeps the same name.
    fn places(&self) -> Places {
        let names = self
            .moves
            .iter()
            .filter(|(old, _)| !crate::note_name::is_note(old))
            .map(|(old, new)| (old.rsplit('/').next().unwrap_or(old), new.as_str()));
        Places::new(None, self.moves.iter()).with_names(names)
    }

    /// Where a link that led to `target` leads now; none when it stays.
    fn target(&self, target: &str, own: &str) -> Option<String> {
        match self.moves.iter().find(|(old, _)| old == target) {
            Some((_, new)) => Some(new.clone()),
            // Something of the project that is not kept: the link stays as written.
            None if target.starts_with(own) => None,
            None => Some(target.to_owned()),
        }
    }

    /// A page as it is kept (`text`, which was at `from` and goes to `rel`),
    /// its links to other kept files leading to their copies. A page with no
    /// such link stays byte for byte.
    pub fn page(&self, text: &str, from: &str, rel: &str, project: &str) -> String {
        let out = self
            .places()
            .in_page(text)
            .unwrap_or_else(|| text.to_owned());
        let own = format!("projects/{project}/");
        let at = format!("projects/{FOLDER}/{rel}");
        let parts = split(&out);
        let body = rewrite_links(parts.body, |link| {
            let Link::Markdown {
                image,
                text,
                destination,
                title,
            } = link
            else {
                return None;
            };
            let old = resolve_link(from, destination)?;
            if old.starts_with(&format!("projects/{FOLDER}/")) {
                return None;
            }
            let new = self.target(&old, &own)?;
            if resolve_link(&at, destination).as_ref() == Some(&new) {
                return None;
            }
            let path_ends = destination.find(['?', '#']).unwrap_or(destination.len());
            let (mark, title) = (
                if *image { "!" } else { "" },
                title.as_ref().map_or(String::new(), |t| format!(" {t}")),
            );
            Some(format!(
                "{mark}[{text}]({}{}{title})",
                relative(&at, &new),
                &destination[path_ends..]
            ))
        });
        let out = if body == parts.body {
            out
        } else {
            join(parts.prefix, &body, eol_of(&out))
        };
        placed(&out)
    }

    /// A board's or a deck's JSON with paths and ids of what is kept followed.
    fn json(&self, text: &str) -> String {
        let out = rewrite::ids(text, &self.ids);
        placed(&self.places().in_json(&out).unwrap_or(out))
    }
}

/// `text` with the stand-in for the new project's folder as its placeholder.
fn placed(text: &str) -> String {
    text.replace(&format!("projects/{FOLDER}/"), "projects/{{slug}}/")
}

/// Writes `{{project}}` for the project's name in what a person reads: the
/// words of cards, slides and labels, never a path, an id or a setting.
fn untitled(value: &mut Value, project: &str) {
    const WORDS: [&str; 5] = ["text", "t", "title", "label", "notes"];
    match value {
        Value::Array(items) => items.iter_mut().for_each(|v| untitled(v, project)),
        Value::Object(map) => {
            for (key, value) in map.iter_mut() {
                match value {
                    Value::String(s) if WORDS.contains(&key.as_str()) && s.contains(project) => {
                        *s = s.replace(project, "{{project}}");
                    }
                    other => untitled(other, project),
                }
            }
        }
        _ => {}
    }
}

/// Whether the raw text of a setup's file at `rel` is what its ending says.
pub(super) fn readable(rel: &str, raw: &str) -> bool {
    if rel.ends_with(".canvas") {
        Canvas::parse(raw).is_ok()
    } else if rel.ends_with(".deck") {
        deck::head_of(raw).is_ok()
    } else if rel.ends_with(diagrams::EXT) {
        diagrams::check_xml(raw).is_ok()
    } else if rel.ends_with(diagrams::SIDECAR_EXT) {
        diagrams::check_svg(raw).is_ok()
    } else {
        true
    }
}

/// The text of the file at `path`, of the kind `kind`, with the size limit.
fn read(vault: &Vault, path: &str, title: &str, kind: &ThingKind) -> Result<String> {
    let file = vault.file_of(path, &[kind.ext])?;
    let meta = fs::symlink_metadata(&file)
        .ok()
        .filter(fs::Metadata::is_file)
        .ok_or_else(|| Error::Invalid(format!("“{path}” is no longer there")))?;
    if meta.len() as usize > MAX_THING_BYTES {
        return Err(Error::Invalid(format!(
            "The {} “{title}” is too large to keep in a setup (at most {} MB)",
            kind.word,
            MAX_THING_BYTES >> 20
        )));
    }
    let text = fs::read_to_string(&file).unwrap_or_default();
    if !readable(path, &text) {
        return Err(Error::Invalid(format!(
            "The {} “{title}” cannot be read, so it cannot be kept in a setup",
            kind.word
        )));
    }
    Ok(text)
}

/// The files the setup holds for the whiteboard, deck or diagram at `path`,
/// kept as `rel`: each by its path in the setup's folder. `nth` tells one
/// deck's id from another's.
pub(super) fn held(
    vault: &Vault,
    path: &str,
    rel: &str,
    nth: usize,
    project: &str,
    kept: &Kept,
) -> Result<Vec<(String, String)>> {
    let kind = kind_of(path)
        .ok_or_else(|| Error::Invalid(format!("“{path}” cannot be kept in a setup")))?;
    let name = path.rsplit('/').next().unwrap_or(path);
    let title = name.strip_suffix(kind.ext).unwrap_or(name);
    let text = read(vault, path, title, kind)?;
    if kind.ext == diagrams::EXT {
        let mut files = vec![(format!("{rel}{HELD}"), text)];
        // The picture is drawn again when there is none, so one that cannot be kept is left out.
        if let Ok(Some(svg)) = diagrams::read_preview(vault, path)
            && svg.len() <= MAX_THING_BYTES
            && diagrams::check_svg(&svg).is_ok()
        {
            files.push((format!("{}{HELD}", diagrams::sidecar_of(rel)), svg));
        }
        return Ok(files);
    }
    no_placeholders(&text, title)?;
    let text = kept.json(&text);
    let mut doc: Value = serde_json::from_str(&text).map_err(|_| {
        Error::Invalid(format!(
            "The {} “{title}” cannot be read, so it cannot be kept in a setup",
            kind.word
        ))
    })?;
    if project.chars().count() >= SHORTEST_NAME {
        untitled(&mut doc, project);
    }
    let text = if kind.ext == ".canvas" {
        Canvas::from_value(doc)?.to_text()
    } else {
        if doc.get("id").is_some_and(Value::is_string) {
            doc["id"] = Value::String(format!("d-{{{{id8:k{nth}}}}}"));
        }
        let mut out =
            serde_json::to_string_pretty(&doc).map_err(|err| Error::Invalid(err.to_string()))?;
        out.push('\n');
        out
    };
    Ok(vec![(format!("{rel}{HELD}"), text)])
}

impl Kasten {
    /// The whiteboards, decks and diagrams in the project's folder, in that order, by path.
    pub(super) fn things_of(&self, folder: &str) -> Result<Vec<SetupThing>> {
        let prefix = format!("projects/{folder}/");
        let walked = self.walk_facts(&[".canvas", ".deck", diagrams::EXT])?;
        let boards = walked
            .boards
            .iter()
            .map(|(file, facts)| (file.path.clone(), facts.title.clone()));
        let decks = walked
            .decks
            .iter()
            .map(|(file, facts)| (file.path.clone(), facts.title.clone()));
        let drawn = walked
            .diagrams
            .iter()
            .map(|file| (file.path.clone(), diagrams::title_of(&file.path)));
        Ok(boards
            .chain(decks)
            .chain(drawn)
            .filter_map(|(path, title)| {
                let inside = path.strip_prefix(&prefix)?;
                Some(SetupThing {
                    kind: kind_of(&path)?.kind,
                    included: inside.matches('/').count() <= 1,
                    title,
                    path,
                })
            })
            .collect())
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    fn kept() -> Kept {
        let mut kept = Kept::default();
        kept.file("projects/trip/pages/plan.md", "pages/plan.md");
        kept.file("projects/trip/talks/map.canvas", "boards/map.canvas");
        kept.file("projects/trip/diagrams/flow.drawio", "diagrams/flow.drawio");
        kept.id("01ABC", "p1");
        kept
    }

    #[test]
    fn links_to_what_is_kept_follow_and_the_others_stay() {
        let page = "![[flow.drawio]] [[projects/trip/pages/plan|Plan]] [m](../talks/map.canvas) [n](other.md) ![p](../../../assets/p.png) [[Plan]]\n";
        assert_eq!(
            kept().page(page, "projects/trip/pages/a.md", "pages/a.md", "trip"),
            "![[projects/{{slug}}/diagrams/flow.drawio]] [[projects/{{slug}}/pages/plan|Plan]] [m](../../../projects/{{slug}}/boards/map.canvas) [n](other.md) ![p](../../../assets/p.png) [[Plan]]\n"
        );
        // A page that was deeper finds its picture from its new place.
        assert_eq!(
            kept().page(
                "![p](../../../../assets/p.png)",
                "projects/trip/pages/x/a.md",
                "pages/a.md",
                "trip"
            ),
            "![p](../../../assets/p.png)"
        );
        let plain = "Nothing [here](https://example.org).\r\n";
        assert_eq!(
            kept().page(plain, "projects/trip/pages/a.md", "pages/a.md", "trip"),
            plain
        );
    }

    #[test]
    fn a_web_address_that_looks_like_a_path_stays() {
        let page = "---\ntitle: A\nprops:\n  site: https://example.com/projects/trip/pages/plan.md\n---\nhttps://example.com/projects/trip/pages/plan [w](https://example.com/projects/trip/talks/map.canvas)\n";
        assert_eq!(
            kept().page(page, "projects/trip/pages/a.md", "pages/a.md", "trip"),
            page
        );
        let board = r#"{"nodes": [{"url": "https://example.com/projects/trip/pages/plan.md"}, {"file": "projects/trip/pages/plan.md"}, {"text": "[w](https://example.com/projects/trip/pages/plan) [[projects/trip/pages/plan]]"}]}"#;
        assert_eq!(
            kept().json(board),
            board
                .replace("\"projects/trip", "\"projects/{{slug}}")
                .replace("[[projects/trip", "[[projects/{{slug}}")
        );
    }

    #[test]
    fn code_that_looks_like_a_link_or_a_path_stays() {
        let code = "```sh\ncp projects/trip/pages/plan.md x\n![[flow.drawio]] [m](../talks/map.canvas) [[projects/trip/pages/plan]]\n```\n`[[projects/trip/pages/plan]]` `[m](../talks/map.canvas)`\n";
        let page = |link: &str| format!("{code}{link}\n");
        assert_eq!(
            kept().page(
                &page("![[flow.drawio]]"),
                "projects/trip/pages/a.md",
                "pages/a.md",
                "trip"
            ),
            page("![[projects/{{slug}}/diagrams/flow.drawio]]")
        );
        let deck = json!({"code": "[[projects/trip/pages/plan]]", "text": code}).to_string();
        assert_eq!(kept().json(&deck), deck);
    }

    #[test]
    fn only_words_take_the_projects_name_out() {
        let mut doc = json!({"title": "Trip talk", "id": "Trip", "nodes": [{"text": "About Trip", "file": "assets/Trip.png"}]});
        untitled(&mut doc, "Trip");
        assert_eq!(
            doc,
            json!({"title": "{{project}} talk", "id": "Trip", "nodes": [{"text": "About {{project}}", "file": "assets/Trip.png"}]})
        );
    }
}
