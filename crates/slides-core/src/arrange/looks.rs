//! Other looks for a slide: its list as steps or in two columns, its picture larger, its figure or
//! its quotation on its own. A look keeps every word and every picture that is on the slide.

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use ts_rs::TS;

use super::held::{Held, has_steps, is_empty_slot, paragraphs_of};
use super::words::{
    are_dates, are_explained, are_short, entries, figure, is_figure, quotation, said,
};
use crate::ids::{ELEMENT, IdGen};
use crate::markdown::escape_inline;
use crate::model::{
    Base, Deck, Element, ListKind, Paragraph, PlaceholderDef, Size, Slide, TableCell, TableEl,
    TableRow, TableStyle, Text, Theme, empty_cell,
};
use crate::ops::{assign_ids, ids_on, placeholder_element, put_on};
use crate::parts::{self, PartItem, PartKind};
use crate::table_fit;

model! {
    /// Another way to show what a slide holds.
    #[derive(Copy)]
    #[serde(rename_all = "kebab-case")]
    pub enum Look {
        /// Each point in a column of its own, in order.
        Steps,
        /// The dates along a line.
        Timeline,
        /// Two things side by side, each with its points.
        Comparison,
        /// Four points around a cross.
        TwoByTwo,
        /// The words in two columns.
        Columns,
        /// The points as a table: each name with what is said about it.
        Table,
        /// The figure large, with what it counts under it.
        KeyNumber,
        /// The words of somebody, set as a quotation.
        Quote,
        /// The picture beside the words, at the right.
        PictureRight,
        /// The picture beside the words, at the left.
        PictureLeft,
        /// The picture as large as the margins allow, with the words as its caption.
        PictureLarge,
        /// The picture across the slide, with one line under it.
        PictureFull,
    }
}

impl Look {
    const ALL: [Look; 12] = [
        Look::Timeline,
        Look::Comparison,
        Look::Steps,
        Look::KeyNumber,
        Look::Quote,
        Look::PictureRight,
        Look::PictureLeft,
        Look::PictureFull,
        Look::PictureLarge,
        Look::TwoByTwo,
        Look::Table,
        Look::Columns,
    ];

    /// What a person calls it, and one line on what changes.
    fn words(self) -> (&'static str, &'static str) {
        match self {
            Look::Steps => ("Steps", "Each point in a column of its own, in order"),
            Look::Timeline => ("Timeline", "The dates along a line"),
            Look::Comparison => ("Side by side", "The two, each with its points under it"),
            Look::TwoByTwo => ("2 by 2", "The four points around a cross"),
            Look::Columns => ("Two columns", "The same words in two columns"),
            Look::Table => ("Table", "Each name with what is said about it, in rows"),
            Look::KeyNumber => (
                "Big number",
                "The figure large, with what it counts under it",
            ),
            Look::Quote => ("Quote", "The words large, with who said them under them"),
            Look::PictureRight => (
                "Picture right",
                "The picture at the right, the words beside it",
            ),
            Look::PictureLeft => (
                "Picture left",
                "The picture at the left, the words beside it",
            ),
            Look::PictureLarge => (
                "Larger picture",
                "The picture as large as the margins allow",
            ),
            Look::PictureFull => (
                "Full picture",
                "The picture across the slide, one line under it",
            ),
        }
    }
}

/// A look that fits a slide, and the slide as it would be.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Idea {
    pub look: Look,
    pub label: &'static str,
    pub hint: &'static str,
    pub slide: Slide,
}

/// A slide being given another look.
struct Bench<'a> {
    ids: &'a mut IdGen,
    theme: &'a Theme,
    size: &'a Size,
    slide: Slide,
}

impl Bench<'_> {
    /// Puts what is at `at` into the slot `role` of the next layout, in the slot's own box.
    fn give_slot(&mut self, at: usize, role: &str) {
        let element = &mut self.slide.elements[at];
        clear_box(element);
        element.base_mut().placeholder = Some(role.to_owned());
    }

    /// Changes the layout; the slots that nothing filled before go first, so none is left behind.
    fn on(mut self, layout: &str) -> Option<Slide> {
        let layout = self.theme.layout(layout)?.clone();
        self.slide.elements.retain(|e| !is_empty_slot(e));
        put_on(self.ids, self.theme, &mut self.slide, &layout);
        Some(self.slide)
    }

    /// A ready-made part under the title, in place of the words at `text`.
    fn part(mut self, text: usize, kind: PartKind, items: &[PartItem]) -> Option<Slide> {
        let layout = self.theme.layout("title-only")?.clone();
        self.slide.elements.remove(text);
        self.slide.elements.retain(|e| !is_empty_slot(e));
        put_on(self.ids, self.theme, &mut self.slide, &layout);
        let room = parts::room(self.theme, (self.size.w, self.size.h));
        let mut part = [parts::part(self.theme, kind, items, room)];
        assign_ids(&mut part, &mut ids_on(&self.slide), self.ids, false);
        self.slide.elements.extend(part);
        Some(self.slide)
    }
}

/// The points of the slide's one text as entries, when the slide is a title and that text.
fn only_list(slide: &Slide, held: &Held) -> Option<(usize, Vec<PartItem>)> {
    let at = only_text(slide, held)?;
    held.title?;
    Some((at, entries(paragraphs_of(&slide.elements[at]))?))
}

/// The slide's one text, when it holds that, perhaps a title, and nothing else.
fn only_text(slide: &Slide, held: &Held) -> Option<usize> {
    match held.texts.as_slice() {
        [at] if held.pictures.is_empty()
            && held.others == 0
            && !has_steps(&slide.elements[*at]) =>
        {
            Some(*at)
        }
        _ => None,
    }
}

/// Where a list falls into two halves of about the same length: between two points of the first level.
pub(super) fn half_way(paragraphs: &[Paragraph]) -> Option<usize> {
    if paragraphs.iter().any(|p| p.list != Some(ListKind::Bullet)) {
        return None;
    }
    let starts: Vec<usize> = (0..paragraphs.len())
        .filter(|i| paragraphs[*i].level.unwrap_or(0) == 0)
        .collect();
    if starts.len() < 4 {
        return None;
    }
    let lines: Vec<usize> = paragraphs
        .iter()
        .map(|p| 1 + said(p).chars().count() / 40)
        .collect();
    let all: usize = lines.iter().sum();
    starts
        .into_iter()
        .skip(1)
        .min_by_key(|at| (lines[..*at].iter().sum::<usize>() * 2).abs_diff(all))
}

/// A slot holding some plain words.
fn slot_with(slot: &PlaceholderDef, id: String, words: &str) -> Element {
    placeholder_element(slot, id, Some(&escape_inline(words, false)))
}

/// Takes an element out of the box it was given, so that its slot's is used.
fn clear_box(element: &mut Element) {
    let base = element.base_mut();
    (base.x, base.y, base.w, base.h) = (None, None, None, None);
    base.rotation = None;
}

fn table_of(theme: &Theme, items: &[PartItem], base: Base, w: f64) -> TableEl {
    let cell = |words: &str, bold: bool| {
        let mut text = Text::plain(words);
        for run in text.paragraphs.iter_mut().flat_map(|p| &mut p.runs) {
            run.bold = bold;
        }
        TableCell {
            text,
            ..empty_cell()
        }
    };
    let mut table = TableEl {
        base,
        columns: vec![1.0; 2],
        rows: items
            .iter()
            .map(|i| TableRow {
                cells: vec![
                    cell(&i.title, true),
                    cell(
                        &i.text.as_deref().unwrap_or_default().replace('\n', ", "),
                        false,
                    ),
                ],
                ..TableRow::default()
            })
            .collect(),
        header_row: false,
        table_style: Some(TableStyle::new("lines")),
        extra: crate::model::Extra::new(),
    };
    table.columns = table_fit::columns_for(theme, &table, w);
    table
}

/// The slide with another look; None when the look does not fit what it holds, or the theme lacks
/// the layout for it.
pub fn arrange(
    ids: &mut IdGen,
    theme: &Theme,
    size: &Size,
    slide: &Slide,
    look: Look,
) -> Option<Slide> {
    let held = Held::of(slide);
    let mut bench = Bench {
        ids,
        theme,
        size,
        slide: slide.clone(),
    };
    match look {
        Look::Steps | Look::Timeline | Look::Comparison | Look::TwoByTwo => {
            let (at, items) = only_list(slide, &held)?;
            let (kind, fits) = match look {
                Look::Steps => (PartKind::Steps, (3..=5).contains(&items.len())),
                Look::Timeline => (
                    PartKind::Timeline,
                    (3..=6).contains(&items.len()) && are_dates(&items),
                ),
                Look::TwoByTwo => (
                    PartKind::TwoByTwo,
                    items.len() == 4 && are_explained(&items),
                ),
                _ => (
                    PartKind::Comparison,
                    items.len() == 2 && are_explained(&items),
                ),
            };
            let short = kind == PartKind::Comparison || are_short(&items);
            (fits && short).then(|| bench.part(at, kind, &items))?
        }
        Look::Table => {
            let (at, items) = only_list(slide, &held)?;
            if !(3..=8).contains(&items.len()) || !are_explained(&items) {
                return None;
            }
            let slot = theme.layout("table")?.placeholder("table")?;
            let mut base = Base::new(bench.slide.elements[at].id());
            base.placeholder = Some("table".to_owned());
            bench.slide.elements[at] = Element::Table(table_of(theme, &items, base, slot.w));
            bench.on("table")
        }
        Look::Columns => match held.texts.as_slice() {
            [a, b] if held.pictures.is_empty() && held.others == 0 => {
                bench.give_slot(*a, "body");
                bench.give_slot(*b, "body2");
                bench.on("two-columns")
            }
            _ => {
                let at = only_text(slide, &held)?;
                let cut = half_way(paragraphs_of(&slide.elements[at]))?;
                bench.give_slot(at, "body");
                let mut second = bench.slide.elements[at].clone();
                let taken = ids_on(slide);
                second.base_mut().id = bench.ids.fresh(ELEMENT, |c| taken.contains(c));
                second.base_mut().placeholder = Some("body2".to_owned());
                if let (Element::Text(first), Element::Text(rest)) =
                    (&mut bench.slide.elements[at], &mut second)
                {
                    rest.text.paragraphs = first.text.paragraphs.split_off(cut);
                }
                bench.slide.elements.insert(at + 1, second);
                bench.on("two-columns")
            }
        },
        Look::KeyNumber => {
            let at = only_text(slide, &held)?;
            let words = paragraphs_of(&slide.elements[at]);
            if let Some(title) = held.title
                && let [name] = paragraphs_of(&slide.elements[title])
                && is_figure(&said(name))
            {
                bench.give_slot(title, "number");
                bench.give_slot(at, "label");
                return bench.on("big-number");
            }
            let [only] = words else { return None };
            let plain = entries(&[Paragraph {
                list: Some(ListKind::Bullet),
                ..only.clone()
            }]);
            let (number, what) = plain.and_then(|_| figure(&said(only)))?;
            if held.title.is_some() {
                return bench.part(
                    at,
                    PartKind::KeyNumber,
                    &[PartItem::new(&number, Some(&what))],
                );
            }
            let layout = theme.layout("big-number")?;
            bench.give_slot(at, "label");
            if let Element::Text(t) = &mut bench.slide.elements[at] {
                t.text.paragraphs = vec![Paragraph::plain(what)];
            }
            let taken = ids_on(slide);
            let id = bench.ids.fresh(ELEMENT, |c| taken.contains(c));
            let slot = layout.placeholder("number")?;
            bench
                .slide
                .elements
                .insert(at, slot_with(slot, id, &number));
            bench.on("big-number")
        }
        Look::Quote => {
            let at = only_text(slide, &held)?;
            let quote = quotation(paragraphs_of(&slide.elements[at]))?;
            if held.title.is_some() {
                return bench.part(at, PartKind::Quote, &[quote]);
            }
            let layout = theme.layout("quote")?;
            let taken = ids_on(slide);
            let id = bench.ids.fresh(ELEMENT, |c| taken.contains(c));
            let own = bench.slide.elements[at].id().to_owned();
            bench.slide.elements[at] = slot_with(layout.placeholder("quote")?, own, &quote.title);
            if let Some(by) = &quote.text {
                let source = slot_with(layout.placeholder("caption")?, id, by);
                bench.slide.elements.insert(at + 1, source);
            }
            bench.on("quote")
        }
        Look::PictureRight | Look::PictureLeft => {
            let picture = only_picture(&held)?;
            if held.texts.len() != 1 {
                return None;
            }
            bench.give_slot(held.texts[0], "body");
            bench.picture(picture);
            if let Some(title) = held.title {
                bench.give_slot(title, "title");
            }
            bench.on(if look == Look::PictureRight {
                "title-image"
            } else {
                "image-left"
            })
        }
        Look::PictureLarge | Look::PictureFull => {
            let picture = only_picture(&held)?;
            let line = match (held.title, held.texts.as_slice()) {
                (Some(title), []) => Some(title),
                (None, [text]) => Some(*text),
                (None, []) => None,
                _ => return None,
            };
            let (layout, role) = if look == Look::PictureLarge {
                ("image-caption", "caption")
            } else {
                ("image-full", "title")
            };
            if let Some(at) = line {
                if paragraphs_of(&slide.elements[at]).len() > 1 {
                    return None;
                }
                bench.give_slot(at, role);
            }
            bench.picture(picture);
            bench.on(layout)
        }
    }
}

impl Bench<'_> {
    /// A picture into the picture's slot. The part of it that is shown was chosen for its old box.
    fn picture(&mut self, at: usize) {
        self.give_slot(at, "image");
        if let Element::Image(image) = &mut self.slide.elements[at] {
            image.crop = None;
        }
    }
}

fn only_picture(held: &Held) -> Option<usize> {
    match held.pictures.as_slice() {
        [at] if held.others == 0 => Some(*at),
        _ => None,
    }
}

/// The looks a slide could have, best first, each with the slide as it would be. The one it has is
/// not among them.
pub fn ideas(deck: &Deck, slide: &str) -> Vec<Idea> {
    deck.slide(slide)
        .map(|slide| ideas_of(&deck.theme, &deck.size, slide))
        .unwrap_or_default()
}

/// The looks of a slide that need not be in a deck: one drawn from a page.
pub fn ideas_of(theme: &Theme, size: &Size, slide: &Slide) -> Vec<Idea> {
    // The ids are only for the pictures of the ideas; doing one makes its own.
    let mut ids = IdGen::new(1);
    let mut ideas: Vec<Idea> = Vec::new();
    for look in Look::ALL {
        // Dates in order are a timeline; the same dates as steps or around a cross say less.
        let shown = |other: Look| ideas.iter().any(|i| i.look == other);
        if (look == Look::Steps && shown(Look::Timeline))
            || (look == Look::TwoByTwo && shown(Look::Timeline))
        {
            continue;
        }
        let Some(made) = arrange(&mut ids, theme, size, slide, look) else {
            continue;
        };
        if made.layout == slide.layout
            && made.elements.len() == slide.elements.len()
            && !matches!(look, Look::Quote | Look::KeyNumber)
        {
            continue;
        }
        let (label, hint) = look.words();
        ideas.push(Idea {
            look,
            label,
            hint,
            slide: made,
        });
    }
    ideas
}

#[cfg(test)]
mod tests;
