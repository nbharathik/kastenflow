//! Which layout some content wants, for whoever makes a slide from an outline or a page.

use super::words::{are_dates, are_short, entries, is_figure, quotation, repeats, said};
use crate::model::{Paragraph, Theme};
use crate::parts::{PartItem, PartKind};

/// One piece of a slide to be: words, or a thing whose kind says where it goes.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Piece<'a> {
    Words(&'a [Paragraph]),
    Quote(&'a [Paragraph]),
    Code,
    Picture,
    Table,
    Chart,
}

/// How a slide is laid out: the layout, by its name in the built-in designs, and a ready-made part to
/// put under the title in place of the words.
#[derive(Clone, Debug, PartialEq)]
pub struct Pick {
    pub layout: &'static str,
    pub part: Option<(PartKind, Vec<PartItem>)>,
}

impl Pick {
    fn layout(layout: &'static str) -> Pick {
        Pick { layout, part: None }
    }
}

/// The part a list of points is best shown as: dates along a line, or a numbered list of three to
/// five short points as steps. None for a list that is best left a list.
fn part_of(paragraphs: &[Paragraph]) -> Option<(PartKind, Vec<PartItem>)> {
    let items = entries(paragraphs)?;
    let numbered = paragraphs
        .iter()
        .filter(|p| p.level.unwrap_or(0) == 0)
        .all(|p| p.list == Some(crate::model::ListKind::Number));
    if (3..=6).contains(&items.len()) && are_dates(&items) && are_short(&items) {
        Some((PartKind::Timeline, items))
    } else if (3..=5).contains(&items.len()) && numbered && are_short(&items) {
        Some((PartKind::Steps, items))
    } else {
        None
    }
}

/// Whether two texts are the same sort of thing, and so belong side by side: two lists, or two
/// paragraphs of about the same length.
fn are_alike(a: &[Paragraph], b: &[Paragraph]) -> bool {
    let is_list = |p: &[Paragraph]| p.iter().all(|p| p.list.is_some());
    let long = |p: &[Paragraph]| p.iter().map(|p| said(p).chars().count()).sum::<usize>() as f64;
    match (is_list(a), is_list(b)) {
        (true, true) => true,
        (false, false) => {
            let (a, b) = (long(a), long(b));
            a.min(b) > a.max(b) * 0.4
        }
        _ => false,
    }
}

/// The layout for a slide called `title` with `pieces` on it. Words that only repeat the title do not
/// count: leave them out (`repeats`).
pub fn pick(title: &str, pieces: &[Piece]) -> Pick {
    let pieces: Vec<Piece> = pieces
        .iter()
        .copied()
        .filter(|p| !matches!(p, Piece::Words(words) if repeats(title, words)))
        .collect();
    let has = |kind: &Piece| pieces.contains(kind);
    match pieces.as_slice() {
        [] => Pick::layout("section"),
        [Piece::Picture] => Pick::layout("image-caption"),
        _ if has(&Piece::Picture) => Pick::layout("title-image"),
        [Piece::Table] => Pick::layout("table"),
        [Piece::Chart] => Pick::layout("chart"),
        [Piece::Code] => Pick::layout("code"),
        [Piece::Quote(_)] => Pick::layout("quote"),
        [Piece::Words(words)] => {
            let short = words.iter().map(|p| said(p).chars().count()).sum::<usize>() <= 160;
            if is_figure(title) && short && words.iter().all(|p| p.list.is_none()) {
                Pick::layout("big-number")
            } else if quotation(words).is_some() {
                Pick::layout("quote")
            } else if let Some(part) = part_of(words) {
                Pick {
                    layout: "title-only",
                    part: Some(part),
                }
            } else {
                Pick::layout("title-body")
            }
        }
        [Piece::Words(a), Piece::Words(b)] if are_alike(a, b) => Pick::layout("two-columns"),
        _ => Pick::layout("title-body"),
    }
}

/// One short sentence as the only words under a title: set a little larger, and not as a list of one
/// point. None for anything longer, or in a theme with no such style.
pub fn as_lead(theme: &Theme, paragraphs: &[Paragraph]) -> Option<Vec<Paragraph>> {
    let [only] = paragraphs else { return None };
    let short = only.list.is_none() && only.style.is_none() && said(only).chars().count() <= 200;
    (short && theme.text_style("lead").is_some()).then(|| {
        vec![Paragraph {
            style: Some("lead".to_owned()),
            ..only.clone()
        }]
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::markdown::parse;

    fn layout(title: &str, words: &str) -> String {
        let paragraphs = parse(words);
        let pick = pick(title, &[Piece::Words(&paragraphs)]);
        pick.part.map_or(pick.layout.to_owned(), |(kind, _)| {
            kind.label().to_lowercase()
        })
    }

    #[test]
    fn the_layout_follows_what_there_is_to_show() {
        assert_eq!(
            layout("How it is made", "1. Cut\n2. Weld\n3. Paint"),
            "steps"
        );
        assert_eq!(layout("Points", "- Cut\n- Weld\n- Paint"), "title-body");
        assert_eq!(
            layout("A history", "- 1817: Drais\n- 1885: Rover\n- 1888: Dunlop"),
            "timeline"
        );
        assert_eq!(layout("73%", "of riders wear a helmet"), "big-number");
        assert_eq!(layout("The wheel", "The wheel."), "section");
        assert_eq!(pick("One", &[Piece::Table]).layout, "table");
        assert_eq!(pick("One", &[Piece::Picture]).layout, "image-caption");
    }

    #[test]
    fn two_lists_stand_side_by_side_and_a_list_after_a_sentence_stays_under_it() {
        let (a, b, line) = (parse("- a\n- b"), parse("- c\n- d"), parse("A sentence."));
        let two = |a, b| pick("t", &[Piece::Words(a), Piece::Words(b)]).layout;
        assert_eq!(two(&a, &b), "two-columns");
        assert_eq!(two(&line, &a), "title-body");
    }
}
