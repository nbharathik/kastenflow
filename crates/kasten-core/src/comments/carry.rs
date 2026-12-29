//! Comments that go along when the text they are about moves to another page.
//!
//! A quote is what a reader sees and the page is Markdown, so the two are
//! compared by their letters and digits alone.

use std::collections::HashSet;

use serde_json::{Map, Value};

use super::{Anchor, Comments, REPLY_TO, anchor_of, anchor_value};
use crate::companions::text_of;
use crate::pages::headings_in_order;

/// A page's body as it was: what moved, and what stood round it.
pub(crate) struct Moved<'a> {
    pub before: &'a str,
    pub text: &'a str,
    pub after: &'a str,
}

/// The letters and digits a reader sees of `markdown`: no addresses, and of
/// a link with a name to show only that name.
fn letters(markdown: &str) -> String {
    let mut out = String::with_capacity(markdown.len());
    let mut rest = markdown;
    while let Some(c) = rest.chars().next() {
        let one_line = |text: &str| !text.contains('\n');
        if let Some((link, after)) = rest.strip_prefix("[[").and_then(|r| r.split_once("]]"))
            && one_line(link)
        {
            let shown = link.rsplit('|').next().unwrap_or(link);
            out.extend(shown.chars().filter(|c| c.is_alphanumeric()));
            rest = after;
        } else if let Some((address, after)) =
            rest.strip_prefix("](").and_then(|r| r.split_once(')'))
            && one_line(address)
        {
            rest = after;
        } else if c == '<'
            && rest[1..].starts_with(|c: char| c.is_ascii_alphabetic() || c == '/')
            && let Some((tag, after)) = rest.split_once('>')
            && one_line(tag)
        {
            rest = after;
        } else {
            if c.is_alphanumeric() {
                out.push(c);
            }
            rest = &rest[c.len_utf8()..];
        }
    }
    out
}

fn only_letters(text: Option<&String>) -> String {
    text.map(|t| t.chars().filter(|c| c.is_alphanumeric()).collect())
        .unwrap_or_default()
}

/// A section as comments name it: its title's letters, and which section of
/// that title it is, from 1.
type Named = (String, u32);

/// The headings of `body` as sections, each with where it starts.
fn sections(body: &str) -> Vec<(Named, usize)> {
    let mut out: Vec<(Named, usize)> = Vec::new();
    for (title, at) in headings_in_order(body) {
        let title = letters(&title);
        let nth = 1 + out.iter().filter(|((t, _), _)| *t == title).count() as u32;
        out.push(((title, nth), at));
    }
    out
}

/// How many characters two runs begin with alike.
fn alike(a: impl Iterator<Item = char>, b: impl Iterator<Item = char>) -> usize {
    a.zip(b).take_while(|(a, b)| a == b).count()
}

/// The page read once for all of its comments.
struct Reading {
    all: String,
    /// The part of `all` that moved.
    from: usize,
    to: usize,
    /// Each section, where it starts in `all`, and whether its heading moved.
    sections: Vec<(Named, usize, bool)>,
}

impl Reading {
    fn of(moved: &Moved) -> Reading {
        let body = [moved.before, moved.text, moved.after].concat();
        let from = letters(moved.before).len();
        let bytes = moved.before.len()..moved.before.len() + moved.text.len();
        Reading {
            all: letters(&body),
            from,
            to: from + letters(moved.text).len(),
            sections: sections(&body)
                .into_iter()
                .map(|(name, at)| (name, letters(&body[..at]).len(), bytes.contains(&at)))
                .collect(),
        }
    }

    /// Whether the section `name` begins in the moved text.
    fn section_went(&self, name: &Named) -> bool {
        self.sections.iter().any(|(n, _, went)| *went && n == name)
    }

    /// Whether the place of `anchor` went with the text.
    fn went(&self, anchor: &Anchor) -> bool {
        let section = (letters(&anchor.section), anchor.nth);
        let quote = only_letters(anchor.quote.as_ref());
        if quote.is_empty() {
            return self.section_went(&section);
        }
        let before = only_letters(anchor.prefix.as_ref());
        let after = only_letters(anchor.suffix.as_ref());
        // Of several places the one in the comment's section, then the one
        // with the same words round it.
        let score = |at: usize| {
            let own = self.sections.iter().rfind(|(_, start, _)| *start <= at);
            let end = at + quote.len();
            (
                own.is_some_and(|(name, _, _)| *name == section),
                alike(self.all[..at].chars().rev(), before.chars().rev())
                    + alike(self.all[end..].chars(), after.chars()),
            )
        };
        let mut best = None;
        for (at, _) in self.all.match_indices(quote.as_str()) {
            let score = score(at);
            if best.is_none_or(|(most, _)| score > most) {
                best = Some((score, at));
            }
        }
        best.is_some_and(|(_, at)| at >= self.from && at + quote.len() <= self.to)
    }

    /// How many sections of `title` before the `nth` moved, or stayed.
    fn earlier(&self, title: &str, nth: u32, moved: bool) -> u32 {
        self.sections
            .iter()
            .filter(|((t, n), _, went)| t == title && *n < nth && *went == moved)
            .count() as u32
    }

    /// The anchor of a comment that stayed, its section counted without those
    /// that left.
    fn stayed(&self, mut anchor: Anchor) -> Anchor {
        let gone = self.earlier(&letters(&anchor.section), anchor.nth, true);
        anchor.nth = anchor.nth.saturating_sub(gone).max(1);
        anchor
    }

    /// The anchor of a comment that went, on a page that had the sections
    /// `there`. One whose section stayed behind is found by its words.
    fn arrived(&self, mut anchor: Anchor, there: &[(Named, usize)]) -> Anchor {
        let title = letters(&anchor.section);
        if self.section_went(&(title.clone(), anchor.nth)) {
            let held = there.iter().filter(|((t, _), _)| *t == title).count() as u32;
            anchor.nth = held + 1 + self.earlier(&title, anchor.nth, true);
        } else {
            anchor.section = String::new();
            anchor.nth = 1;
        }
        anchor
    }
}

impl Comments {
    /// Hands the comments on the moved text, with their answers, over to `to`,
    /// the comments of the page that read `there` before the text came to its
    /// end. Whether anything changed.
    pub(crate) fn hand_over(&mut self, to: &mut Comments, moved: &Moved, there: &str) -> bool {
        let page = Reading::of(moved);
        let there = sections(there);
        let was = self.doc.clone();
        let ids: HashSet<String> = self.comments().into_iter().map(|c| c.id).collect();
        // The comment an entry goes with: the one it answers, or itself.
        let thread = |item: &Map<String, Value>| {
            text_of(item, REPLY_TO)
                .filter(|id| ids.contains(*id))
                .or_else(|| text_of(item, "id"))
                .map(str::to_owned)
        };
        let going: HashSet<String> = self
            .doc
            .items()
            .iter()
            .filter_map(Value::as_object)
            .filter(|item| page.went(&anchor_of(item)))
            .filter_map(|item| Some((text_of(item, "id")?.to_owned(), thread(item)?)))
            .filter(|(id, thread)| id == thread)
            .map(|(id, _)| id)
            .collect();
        for mut value in std::mem::take(self.doc.items_mut()) {
            let mut gone = false;
            if let Some(item) = value.as_object_mut() {
                gone = thread(item).is_some_and(|id| going.contains(&id));
                let old = anchor_of(item);
                let new = if gone {
                    page.arrived(old.clone(), &there)
                } else {
                    page.stayed(old.clone())
                };
                if new != old {
                    let kept = item.get("anchor").and_then(Value::as_object).cloned();
                    let new = anchor_value(&new, kept.unwrap_or_default());
                    item.insert("anchor".to_owned(), new);
                }
            }
            let list = if gone { &mut *to } else { &mut *self };
            list.doc.items_mut().push(value);
        }
        self.doc != was
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn answers_follow_a_comment_whose_id_is_taken_on_the_page_it_is_merged_into() {
        let text = r#"{"format":"kasten-comments","comments":[
            {"id":"a","anchor":{"section":"","nth":1},"text":"1"},
            {"id":"b","replyTo":"a","anchor":{"section":"","nth":1},"text":"2"}]}"#;
        let from = Comments::parse(text).unwrap();
        let mut to = from.clone();
        let mut next = 0;
        let fresh = || {
            next += 1;
            format!("new-{next}")
        };
        assert_eq!(to.take_in(&from, Clone::clone, fresh).unwrap(), 2);
        let all = to.comments();
        assert_eq!(all.len(), 4);
        assert_eq!(all[1].reply_to.as_deref(), Some("a"));
        assert_ne!(all[2].id, "a");
        assert_eq!(all[3].reply_to.as_ref(), Some(&all[2].id));
    }

    #[test]
    fn a_comment_goes_with_its_words_and_its_answers() {
        let text = r#"{"format":"kasten-comments","comments":[
            {"id":"a","x-own":1,"anchor":{"section":"B","nth":1,"quote":"see the plan now","k":2},"text":"1"},
            {"id":"b","anchor":{"section":"A","nth":1,"quote":"same words"},"text":"2"},
            {"id":"c","anchor":{"section":"B","nth":1,"quote":"same words"},"text":"3"},
            {"id":"d","replyTo":"a","anchor":{"section":"B","nth":1,"quote":"see the plan now"},"text":"4"},
            {"id":"e","anchor":{"section":"B","nth":2},"text":"5"},
            {"id":"f","anchor":{"section":"","nth":1,"quote":"gone"},"text":"6"}]}"#;
        let mut from = Comments::parse(text).unwrap();
        let mut to = Comments::new();
        let moved = Moved {
            before: "## A\n\nsame words\n\n",
            text: "## B\n\nsame *words*, see [the](http://x.org/a) [[p|plan]] **now**",
            after: "\n\n## B\n\nrest\n",
        };
        assert!(from.hand_over(&mut to, &moved, "# B\n"));
        let ids = |c: &Comments| {
            let all = c.comments();
            all.into_iter().map(|c| c.id).collect::<Vec<_>>()
        };
        assert_eq!(ids(&to), ["a", "c", "d"]);
        assert_eq!(ids(&from), ["b", "e", "f"]);
        assert_eq!(to.comments()[0].anchor.nth, 2);
        assert_eq!(from.comments()[1].anchor.nth, 1);
        assert!(to.to_text().contains("x-own") && to.to_text().contains("\"k\""));
    }

    #[test]
    fn a_comment_whose_section_stayed_is_found_by_its_words() {
        let text = r#"{"comments":[{"id":"a","anchor":{"section":"A","nth":1,"quote":"two"},"text":"1"}]}"#;
        let mut from = Comments::parse(text).unwrap();
        let mut to = Comments::new();
        let moved = Moved {
            before: "# A\n\none\n\n",
            text: "two",
            after: "\n",
        };
        assert!(from.hand_over(&mut to, &moved, ""));
        assert_eq!(to.comments()[0].anchor.section, "");
    }
}
