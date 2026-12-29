//! Changes to a highlights file that concern more than one highlight: the
//! parts of a passage that runs over pages, which a person treats as one;
//! highlights put back as they were; and quotes read again from the PDF.

use std::collections::HashSet;

use serde::Deserialize;
use serde_json::{Map, Value};

use super::{
    Highlight, HighlightEdit, MAX_RECTS, NewHighlight, Passage, Sidecar, check_text, field,
    highlight_of, passages, plain_id,
};
use crate::error::{Error, Result};

/// The most highlights added or put back in one go.
pub const MAX_AT_ONCE: usize = 5_000;

/// A highlight's words as they were read again from its place in the PDF.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReadAgain {
    pub id: String,
    pub text: String,
}

/// A highlight taken out: where it stood, and its entry with every key,
/// those KastenFlow does not know included.
#[derive(Debug, Clone, PartialEq)]
pub struct Removed {
    at: usize,
    item: Value,
}

impl Removed {
    pub fn id(&self) -> &str {
        field(&self.item, "id").unwrap_or_default()
    }
}

/// Whether two quotes are the same words: nothing but white space and hyphens
/// differs, as when words were glued together or split at a line's end.
pub fn same_words(a: &str, b: &str) -> bool {
    let bare =
        |c: &char| !c.is_whitespace() && !matches!(c, '-' | '\u{ad}' | '\u{2010}' | '\u{2011}');
    let mut left = a.chars().filter(bare).peekable();
    left.peek().is_some() && left.eq(b.chars().filter(bare))
}

/// Refuses a list too long for one change.
pub fn check_count(count: usize) -> Result<()> {
    if count > MAX_AT_ONCE {
        return Err(Error::Invalid(format!(
            "At most {MAX_AT_ONCE} highlights go in at once"
        )));
    }
    Ok(())
}

/// Why a highlight cannot be put back, if it cannot. What another program
/// wrote (its colour, no rectangles) is no reason: it goes back as it was.
fn check_back(h: &Highlight) -> Result<()> {
    let bad = |why: &str| Err(Error::Invalid(why.to_owned()));
    if !plain_id(&h.id) || h.group.as_deref().is_some_and(|id| !plain_id(id)) {
        return bad("A highlight's id has letters, digits, - and _ only");
    }
    if h.page == 0 {
        return bad("Pages count from 1");
    }
    if h.rects.len() > MAX_RECTS || h.rects.iter().flatten().any(|n| !n.is_finite()) {
        return bad("A highlight's rectangles are not right");
    }
    check_text("text", &h.text)?;
    check_text("comment", h.comment.as_deref().unwrap_or(""))?;
    let short = [&Some(h.color.clone()), &h.card_id, &h.created]
        .into_iter()
        .flatten()
        .all(|text| text.len() <= 200);
    if !short {
        return bad("A highlight's colour, card or date is too long");
    }
    Ok(())
}

/// The entry of `h`. With what was taken out, its other keys are kept.
fn entry_of(h: &Highlight, taken: Option<&Removed>) -> Value {
    let known = |item: &Value| highlight_of(item).map(|read| Highlight { card: None, ..read });
    let asked = Highlight {
        card: None,
        ..h.clone()
    };
    if let Some(taken) = taken.filter(|t| known(&t.item).as_ref() == Some(&asked)) {
        return taken.item.clone();
    }
    let mut item = taken
        .and_then(|t| t.item.as_object().cloned())
        .unwrap_or_default();
    let mut put = |key: &str, value: Option<Value>| match value {
        Some(value) => {
            item.insert(key.to_owned(), value);
        }
        None => {
            item.shift_remove(key);
        }
    };
    let text = |value: &Option<String>| value.clone().map(Value::from);
    put("id", Some(h.id.clone().into()));
    put("page", Some(h.page.into()));
    let rects = h.rects.iter().map(|r| Value::from(r.to_vec())).collect();
    put("rects", Some(Value::Array(rects)));
    put("text", Some(h.text.clone().into()));
    put("color", Some(h.color.clone().into()));
    put("comment", text(&h.comment));
    put("created", text(&h.created));
    put("group", text(&h.group));
    put("card_id", text(&h.card_id));
    Value::Object(item)
}

impl Sidecar {
    fn at(&self, id: &str) -> Result<usize> {
        self.items()
            .iter()
            .position(|item| field(item, "id") == Some(id))
            .ok_or_else(|| Error::Invalid(format!("No highlight {id} in this source")))
    }

    /// Where the parts of the passage that `id` belongs to stand, the first
    /// part first; a highlight of its own is its only part.
    fn parts_of(&self, id: &str) -> Result<Vec<usize>> {
        let at = self.at(id)?;
        let items = self.items();
        let group = field(&items[at], "group").unwrap_or(id);
        let mut parts: Vec<usize> = (0..items.len())
            .filter(|&i| field(&items[i], "group") == Some(group))
            .collect();
        if !parts.contains(&at) {
            parts.push(at);
        }
        let first = if group == id {
            Some(at)
        } else {
            self.at(group).ok()
        };
        if let Some(first) = first {
            parts.retain(|&i| i != first);
            parts.insert(0, first);
        }
        Ok(parts)
    }

    fn entry(&mut self, at: usize) -> Option<&mut Map<String, Value>> {
        self.items_mut().get_mut(at).and_then(Value::as_object_mut)
    }

    /// The whole passage that highlight `id` is a part of.
    pub fn passage(&self, id: &str) -> Option<Passage> {
        passages(&self.highlights())
            .into_iter()
            .find(|passage| passage.ids.iter().any(|part| part == id))
    }

    /// Adds `new` under `ids`, one for each. `linked` makes them the parts of
    /// one passage, whose comment is on the first. All of them, or none.
    pub fn add_all(
        &mut self,
        ids: &[String],
        new: &[NewHighlight],
        linked: bool,
        created: &str,
    ) -> Result<Vec<Highlight>> {
        check_count(new.len())?;
        for highlight in new {
            highlight.check()?;
        }
        let mut seen: HashSet<&str> = self
            .items()
            .iter()
            .filter_map(|item| field(item, "id"))
            .collect();
        if ids.len() != new.len() || !ids.iter().all(|id| seen.insert(id)) {
            return Err(Error::Invalid(
                "Each highlight needs an id of its own".to_owned(),
            ));
        }
        let mut new = new.to_vec();
        let linked = linked && new.len() > 1;
        if linked {
            let said =
                |h: &NewHighlight| h.comment.as_deref().is_some_and(|c| !c.trim().is_empty());
            let comments: Vec<String> = new
                .iter()
                .filter(|h| said(h))
                .filter_map(|h| h.comment.clone())
                .collect();
            new.iter_mut().for_each(|h| h.comment = None);
            new[0].comment = (!comments.is_empty()).then(|| comments.join("\n\n"));
            new[0].check()?;
        }
        let mut added = Vec::with_capacity(new.len());
        for (id, highlight) in ids.iter().zip(&new) {
            let mut kept = self.add(id, highlight, created)?;
            if linked {
                let last = self.items().len() - 1;
                if let Some(entry) = self.entry(last) {
                    entry.insert("group".to_owned(), ids[0].clone().into());
                }
                kept.group = Some(ids[0].clone());
            }
            added.push(kept);
        }
        Ok(added)
    }

    /// Changes highlight `id` as `edit` says. A passage over several pages
    /// takes a colour in all its parts and keeps its comment on the first.
    pub fn edit(&mut self, id: &str, edit: &HighlightEdit) -> Result<Highlight> {
        if let Some(color) = &edit.color {
            super::check_color(color)?;
        }
        if let Some(comment) = &edit.comment {
            check_text("comment", comment)?;
        }
        let at = self.at(id)?;
        let parts = self.parts_of(id)?;
        if let Some(color) = &edit.color {
            for &part in &parts {
                if let Some(entry) = self.entry(part) {
                    entry.insert("color".to_owned(), color.clone().into());
                }
            }
        }
        if let Some(comment) = edit.comment.as_deref().map(str::trim) {
            // Without one on the first part, the comment shown is another
            // part's, and that is the one replaced.
            if field(&self.items()[parts[0]], "comment").is_none() {
                for &part in &parts {
                    if let Some(entry) = self.entry(part) {
                        entry.shift_remove("comment");
                    }
                }
            }
            if let Some(entry) = self.entry(parts[0]) {
                if comment.is_empty() {
                    entry.shift_remove("comment");
                } else {
                    entry.insert("comment".to_owned(), comment.into());
                }
            }
        }
        // Another tool may have written the highlight in a way it cannot read.
        highlight_of(&self.items()[at]).ok_or_else(|| {
            Error::Invalid(format!(
                "The highlight {id} is saved in a form KastenFlow cannot read"
            ))
        })
    }

    /// Notes the card made from the passage of highlight `id`, on every part.
    pub fn set_card(&mut self, id: &str, card_id: &str) -> Result<()> {
        for part in self.parts_of(id)? {
            if let Some(entry) = self.entry(part) {
                entry.insert("card_id".to_owned(), card_id.into());
            }
        }
        Ok(())
    }

    /// Takes the passage of highlight `id` out, all its parts; its card, if
    /// any, stays. Gives what `put_back` needs to have them as they were.
    pub fn remove(&mut self, id: &str) -> Result<Vec<Removed>> {
        let mut parts = self.parts_of(id)?;
        parts.sort_unstable();
        let mut removed: Vec<Removed> = parts
            .into_iter()
            .rev()
            .map(|at| Removed {
                at,
                item: self.items_mut().remove(at),
            })
            .collect();
        removed.reverse();
        Ok(removed)
    }

    /// Puts `highlights` back. One found in `removed` gets its place and all
    /// its keys again; another goes behind those made before it. Refused as a
    /// whole when one of the ids is there.
    pub fn put_back(&mut self, highlights: &[Highlight], removed: &[Removed]) -> Result<()> {
        check_count(highlights.len())?;
        let mut seen: HashSet<&str> = self
            .items()
            .iter()
            .filter_map(|item| field(item, "id"))
            .collect();
        for h in highlights {
            check_back(h)?;
            if !seen.insert(&h.id) {
                return Err(Error::Invalid(format!(
                    "The highlight {} is there already, so it was not put back over it",
                    h.id
                )));
            }
        }
        let taken = |h: &Highlight| removed.iter().find(|r| r.id() == h.id);
        let mut known: Vec<(&Highlight, &Removed)> = highlights
            .iter()
            .filter_map(|h| Some((h, taken(h)?)))
            .collect();
        // From the front, so each place counts the ones before it.
        known.sort_by_key(|(_, r)| r.at);
        for (h, r) in known {
            let at = r.at.min(self.items().len());
            self.items_mut().insert(at, entry_of(h, Some(r)));
        }
        for h in highlights.iter().filter(|h| taken(h).is_none()) {
            let before = |item: &Value| match (field(item, "created"), h.created.as_deref()) {
                (Some(theirs), Some(own)) => theirs <= own,
                _ => true,
            };
            let at = self.items().iter().rposition(before).map_or(0, |i| i + 1);
            self.items_mut().insert(at, entry_of(h, None));
        }
        Ok(())
    }

    /// Takes over quotes read again from the PDF, each only when nothing but
    /// spaces and hyphens differs from the one kept. Gives the ids that changed.
    pub fn reread(&mut self, texts: &[ReadAgain]) -> Vec<String> {
        let mut changed = Vec::new();
        for read in texts {
            let new = read.text.trim();
            let Ok(at) = self.at(&read.id) else {
                continue;
            };
            let old = field(&self.items()[at], "text").unwrap_or_default();
            if old == new || !same_words(old, new) || check_text("text", new).is_err() {
                continue;
            }
            if let Some(entry) = self.entry(at) {
                entry.insert("text".to_owned(), new.into());
                changed.push(read.id.clone());
            }
        }
        changed
    }
}
