//! Putting slides aside in the deck's archive, and bringing them back. The slide goes in and out whole, so
//! nothing it holds is lost; `set_slide_flags` is the operation that does it, so an agent needs no tool of its own.

use std::collections::{HashMap, HashSet};

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use ts_rs::TS;

use super::slides::after_stack;
use super::{Cx, Op, Scope, op_types};
use crate::error::{Error, Result};
use crate::ids::SLIDE;
use crate::model::{ArchivedSlide, Deck, Extra, Slide, Theme};

/// A section that began at one of the slides that go (deleted, or put aside) begins at the next slide left,
/// unless another section already does; with none left, the section goes.
pub(super) fn pass_sections_on(deck: &mut Deck, gone: &HashSet<&String>) {
    let mut starts: HashSet<String> = deck.sections.iter().map(|s| s.starts_at.clone()).collect();
    let mut moved = Vec::new();
    for section in &deck.sections {
        if !gone.contains(&section.starts_at) {
            continue;
        }
        let from = deck.index_of(&section.starts_at).unwrap_or(0);
        let next = deck
            .slides
            .iter()
            .skip(from)
            .find(|s| !gone.contains(&s.id))
            .map(|s| s.id.clone());
        // A slide begins one section at most: the first section that goes to it keeps it, and the ones after it go.
        let claimed = next.filter(|n| starts.insert(n.clone()));
        moved.push((section.starts_at.clone(), claimed));
    }
    for (from, to) in moved {
        match to {
            Some(id) => {
                if let Some(s) = deck.sections.iter_mut().find(|s| s.starts_at == from) {
                    s.starts_at = id;
                }
            }
            None => deck.sections.retain(|s| s.starts_at != from),
        }
    }
}

/// Puts the slides aside, each remembering the slide it followed.
pub(super) fn archive(cx: &mut Cx, ids: &[String]) -> Result<()> {
    for id in ids {
        cx.deck.slide(id).ok_or_else(|| Error::no_slide(id))?;
    }
    let gone: HashSet<&String> = ids.iter().collect();
    if cx.deck.slides.iter().all(|s| gone.contains(&s.id)) {
        return Err(Error::refused(
            "A deck keeps at least one slide in its flow; put others aside, not all.",
        ));
    }
    pass_sections_on(cx.deck, &gone);
    // The slide each followed is the nearest one before it that stays.
    let mut previous: Option<String> = None;
    let mut aside = Vec::new();
    let mut flow = Vec::with_capacity(cx.deck.slides.len());
    for slide in std::mem::take(&mut cx.deck.slides) {
        if gone.contains(&slide.id) {
            aside.push(ArchivedSlide {
                slide,
                after: previous.clone(),
                extra: Extra::new(),
            });
        } else {
            previous = Some(slide.id.clone());
            flow.push(slide);
        }
    }
    cx.deck.slides = flow;
    cx.deck.archive.extend(aside);
    if let Some(first) = cx.deck.slides.first_mut() {
        first.backup = false;
    }
    Ok(())
}

/// A slide that comes from the past may name a layout the theme has dropped since: it keeps its own elements and takes a
/// layout that exists (the blank one, or the first).
fn keep_a_layout(theme: &Theme, slide: &mut Slide) {
    if theme.layout(&slide.layout).is_some() {
        return;
    }
    let fallback = theme
        .layout("blank")
        .or_else(|| theme.layouts.first())
        .map(|l| l.name.clone());
    if let Some(name) = fallback {
        slide.layout = name;
    }
}

/// Brings archived slides back: after the slide each followed, or at the end, or when that slide is gone.
pub(super) fn restore(cx: &mut Cx, ids: &[String], to_end: bool) -> Result<()> {
    let mut wanted = Vec::new();
    for id in ids {
        let at = cx
            .deck
            .archive
            .iter()
            .position(|a| &a.slide.id == id)
            .ok_or_else(|| {
                Error::refused(format!(
                    "The slide `{id}` is not in the archive, so there is nothing to bring back."
                ))
            })?;
        if !wanted.contains(&at) {
            wanted.push(at);
        }
    }
    let mut entries: Vec<ArchivedSlide> = Vec::new();
    for &at in &wanted {
        entries.push(cx.deck.archive[at].clone());
    }
    let kept: Vec<ArchivedSlide> = std::mem::take(&mut cx.deck.archive)
        .into_iter()
        .enumerate()
        .filter(|(i, _)| !wanted.contains(i))
        .map(|(_, entry)| entry)
        .collect();
    cx.deck.archive = kept;
    let mut taken = cx.deck.taken_slide_ids();
    // Slides put back after the same slide go one after the other, in the order given.
    let mut tail: HashMap<Option<String>, String> = HashMap::new();
    for entry in entries {
        let mut slide: Slide = entry.slide;
        if taken.contains(&slide.id) {
            slide.id = cx.ids.fresh(SLIDE, |c| taken.contains(c));
        }
        taken.insert(slide.id.clone());
        keep_a_layout(&cx.deck.theme, &mut slide);
        let anchor = if to_end {
            None
        } else {
            tail.get(&entry.after)
                .cloned()
                .or_else(|| entry.after.clone())
        };
        let at = match (&anchor, to_end) {
            (_, true) => cx.deck.slides.len(),
            (Some(id), false) => match cx.deck.index_of(id) {
                Some(i) if slide.backup => i + 1,
                Some(i) => after_stack(cx.deck, i),
                None => cx.deck.slides.len(),
            },
            (None, false) => 0,
        };
        if !to_end {
            tail.insert(entry.after.clone(), slide.id.clone());
        }
        cx.deck.slides.insert(at, slide);
    }
    if let Some(first) = cx.deck.slides.first_mut() {
        first.backup = false;
    }
    Ok(())
}

op_types! {
    /// Puts a slide read from an older version of the deck in the deck.
    pub struct PutSlide {
        /// The slide as it was.
        pub slide: Slide,
        /// The slide it followed there; it goes after that one when the deck has no slide with its id,
        /// and at the end when that slide is gone too.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        pub after: Option<String>,
    }
}

impl Op for PutSlide {
    type Output = ();
    const NAME: &'static str = "put_slide";
    const ABOUT: &'static str = "Put a slide as an older version of the deck had it: in place of the slide with the same id, or, when the deck has none, after the slide it followed.";

    fn scope(&self, _: &Deck) -> Scope {
        Scope::slide(&self.slide.id).with_order().with_meta()
    }

    fn run(self, cx: &mut Cx) -> Result<()> {
        let mut slide = self.slide;
        // The same as when it comes back from the archive: an older slide whose layout is gone is still worth having.
        keep_a_layout(&cx.deck.theme, &mut slide);
        // What an assistant did in another version is not said by a slide that comes from it.
        slide.extra.remove(crate::marks::KEY);
        match cx.deck.index_of(&slide.id) {
            Some(i) => cx.deck.slides[i] = slide,
            None => {
                // A slide that was put aside since is brought out of the archive: it is the same slide.
                cx.deck.archive.retain(|a| a.slide.id != slide.id);
                let at = match self.after.as_deref().and_then(|id| cx.deck.index_of(id)) {
                    Some(i) => after_stack(cx.deck, i),
                    None if self.after.is_none() => 0,
                    None => cx.deck.slides.len(),
                };
                cx.deck.slides.insert(at, slide);
            }
        }
        if let Some(first) = cx.deck.slides.first_mut() {
            first.backup = false;
        }
        Ok(())
    }
}
