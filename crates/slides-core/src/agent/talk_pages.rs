//! A deck made from a page, for an assistant: which slides are older than their page, and bringing them up to date.
//! The page is read by the store and never given by the assistant, so a slide can only come to say what its page says.
//! A slide a person changed is theirs: it is shown as older, and only they decide about it, in the editor.

use std::collections::BTreeMap;

use serde_json::{Value, json};

use super::store::Store;
use super::{ToolError, images};
use crate::model::Deck;
use crate::page::{self, Block, Sizes};
use crate::talk::{TalkState, standing};

pub(super) const OP: &str = "update_talk_slides";
/// The most new sections named; the rest are counted.
const MOST_NAMED: usize = 5;

/// What is said of a page that cannot be read: nothing of it, not even its name.
const UNREADABLE: &str = "A page slides of this deck were made from has changed or cannot be read here, so whether they are up to date is not known.";

/// The pages the deck's slides were made from, each once, with the page's own id.
fn pages(deck: &Deck) -> Vec<(String, Option<String>)> {
    let mut out: Vec<(String, Option<String>)> = Vec::new();
    for talk in deck.slides.iter().filter_map(|s| s.talk.as_ref()) {
        if !out.iter().any(|(page, _)| *page == talk.page) {
            out.push((talk.page.clone(), talk.id.clone()));
        }
    }
    out
}

/// How the deck stands to its pages, for `get_deck`.
#[derive(Default)]
pub(super) struct Standing {
    /// What to say beside a slide, by its id.
    pub notes: BTreeMap<String, &'static str>,
    pub lines: Vec<String>,
    pub data: Vec<Value>,
}

fn count(n: usize, one: &str, many: &str) -> String {
    format!("{n} {}", if n == 1 { one } else { many })
}

pub(super) fn standing_of(store: &mut dyn Store, deck: &Deck) -> Standing {
    let mut out = Standing::default();
    let all = pages(deck);
    for (path, id) in &all {
        let Some(read) = store.page(path, id.as_deref()) else {
            if !out.lines.iter().any(|l| l == UNREADABLE) {
                out.lines.push(UNREADABLE.to_owned());
                out.data
                    .push(json!({ "state": "changed or unreadable", "note": UNREADABLE }));
            }
            continue;
        };
        let found = standing(deck, &read.markdown, &read.title, path);
        if found.is_empty() {
            continue;
        }
        let mut news = Vec::new();
        let (mut older, mut edited, mut gone) = (0, 0, 0);
        let mut changes = Vec::new();
        for (state, slide, _, title) in found {
            let note = match state {
                TalkState::Update => {
                    older += 1;
                    "older than its page"
                }
                TalkState::Edited => {
                    edited += 1;
                    "older than its page and changed by hand"
                }
                TalkState::Gone => {
                    gone += 1;
                    "its section is no longer in its page"
                }
                TalkState::New => {
                    news.push(title.clone());
                    ""
                }
            };
            if let Some(id) = slide.as_ref().filter(|_| !note.is_empty()) {
                out.notes.insert(id.clone(), note);
            }
            changes.push(json!({ "state": state, "slide": slide, "section": title }));
        }
        let mut parts = Vec::new();
        if older > 0 {
            parts.push(format!(
                "{} older than it",
                count(older, "slide is", "slides are")
            ));
        }
        if edited > 0 {
            parts.push(format!(
                "{} older and changed by hand (the person decides about those in the editor)",
                count(edited, "slide is", "slides are")
            ));
        }
        if gone > 0 {
            parts.push(format!(
                "{} a section it no longer has (taking a slide out is the person's to decide)",
                count(gone, "slide shows", "slides show")
            ));
        }
        if !news.is_empty() {
            let more = news.len().saturating_sub(MOST_NAMED);
            let named: Vec<String> = news
                .iter()
                .take(MOST_NAMED)
                .map(|t| format!("\"{t}\""))
                .collect();
            parts.push(format!(
                "{} no slide yet: {}{}",
                count(news.len(), "section has", "sections have"),
                named.join(", "),
                if more > 0 {
                    format!(" and {more} more")
                } else {
                    String::new()
                }
            ));
        }
        let mut line = format!(
            "Made from the page {path}, which has changed since: {}.",
            parts.join("; ")
        );
        if older > 0 || !news.is_empty() {
            let input = if all.len() > 1 {
                json!({ "page": path })
            } else {
                json!({})
            };
            line.push_str(&format!(
                " To bring the untouched slides up to date and add the new ones, as one change: update_elements with operations [{}].",
                json!({ "op": OP, "input": input })
            ));
        }
        // A host may hand on the data alone, so it says everything the lines do.
        out.data
            .push(json!({ "page": path, "state": "changed", "note": line, "changes": changes }));
        out.lines.push(line);
    }
    out
}

/// The sizes of the page's pictures, so that they keep their shape; one that cannot be read has none.
fn sizes_of(store: &mut dyn Store, markdown: &str) -> Sizes {
    page::blocks(markdown)
        .into_iter()
        .filter_map(|block| match block {
            Block::Image { src, .. } => Some(src),
            _ => None,
        })
        .filter_map(|src| {
            let (w, h) = images::dimensions(&store.read_asset(&src).ok()?)?;
            Some((src, (f64::from(w), f64::from(h))))
        })
        .collect()
}

/// Gives each update of a batch the page as it is now. What the assistant sent in its place is refused.
pub(super) fn fill(
    store: &mut dyn Store,
    deck: &Deck,
    operations: &mut [(String, Value)],
) -> Result<(), ToolError> {
    for (_, input) in operations.iter_mut().filter(|(op, _)| op == OP) {
        for own in ["markdown", "title", "sizes", "keep"] {
            if input.get(own).is_some_and(|v| !v.is_null()) {
                return Err(ToolError::new(format!(
                    "`{OP}` reads the page itself: leave out `{own}`. Its input is {{}}, or `page` when the deck was made from several pages. Edit the page first when the slides should say something else."
                )));
            }
        }
        let known = pages(deck);
        let wanted = input.get("page").and_then(Value::as_str);
        let Some((path, id)) = known
            .iter()
            .find(|(path, _)| wanted.is_none_or(|w| w == path))
        else {
            return Err(ToolError::new(
                "No slide of this deck was made from that page. get_deck names the pages it was made from.",
            ));
        };
        let read = store
            .page(path, id.as_deref())
            .ok_or_else(|| ToolError::new("The page these slides were made from cannot be read here, so they stay as they are."))?;
        if !input.is_object() {
            *input = json!({});
        }
        input["sizes"] = json!(sizes_of(store, &read.markdown));
        input["markdown"] = json!(read.markdown);
        input["title"] = json!(read.title);
        input["page"] = json!(path);
    }
    Ok(())
}

/// Picks what an update takes: every untouched slide and every new section. A key for a slide a person changed, or for
/// one whose section is gone, is not an assistant's to give.
pub(super) fn pick(deck: &Deck, input: &mut Value) -> Result<(), ToolError> {
    if input.get("markdown").is_none() {
        return Err(ToolError::new(format!(
            "`{OP}` is a step of update_elements, which reads the page for it."
        )));
    }
    let word = |name: &str| input.get(name).and_then(Value::as_str).unwrap_or_default();
    let open: Vec<String> = standing(deck, word("markdown"), word("title"), word("page"))
        .into_iter()
        .filter(|(state, ..)| matches!(state, TalkState::Update | TalkState::New))
        .map(|(_, _, key, _)| key)
        .collect();
    match input.get("keys").and_then(Value::as_array) {
        None => input["keys"] = json!(open),
        Some(keys) => {
            if let Some(other) = keys.iter().find(|k| !open.iter().any(|o| *k == o)) {
                return Err(ToolError::new(format!(
                    "`{other}` is not a slide that can be brought up to date: a slide changed by hand, or one whose section is gone, is the person's to decide about in the editor. Leave `keys` out to take every slide that can."
                )));
            }
        }
    }
    Ok(())
}
