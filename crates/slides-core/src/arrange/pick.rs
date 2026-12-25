//! Which layout some content wants, for whoever makes a slide from an outline or a page.

use super::looks::half_way;
use super::words::{
    are_dates, are_explained, are_short, entries, figure, is_figure, quotation, repeats, said,
};
use crate::model::{ListKind, Paragraph, Theme};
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

/// How many slides of a title and words may stand next to each other before the next one is given another look.
const ALIKE: usize = 2;
/// The most characters said about each of two things that stand side by side.
const SIDE: usize = 260;
/// The most characters of a point that stands in a column.
const COLUMN_POINT: usize = 80;

/// The points of a list, when making entries of them loses nothing: a to-do would lose its tick.
fn points(paragraphs: &[Paragraph]) -> Option<Vec<PartItem>> {
    paragraphs
        .iter()
        .all(|p| p.list_style.is_none())
        .then(|| entries(paragraphs))?
}

/// The part that shows some words another way than as a list under the title.
fn other_part(words: &[Paragraph]) -> Option<(PartKind, Vec<PartItem>)> {
    if let [only] = words
        && only.level.unwrap_or(0) == 0
    {
        // Read as a point, so that a link or a formula in it is seen and kept.
        points(&[Paragraph {
            list: Some(ListKind::Bullet),
            ..only.clone()
        }])?;
        let (number, what) = figure(&said(only))?;
        return Some((
            PartKind::KeyNumber,
            vec![PartItem::new(&number, Some(&what))],
        ));
    }
    let items = points(words)?;
    let numbered = words.iter().any(|p| p.list == Some(ListKind::Number));
    let said_of = |i: &PartItem| i.text.as_deref().map_or(0, |t| t.chars().count());
    if numbered || !are_explained(&items) {
        return None;
    }
    match items.len() {
        2 if items.iter().all(|i| said_of(i) <= SIDE) => Some((PartKind::Comparison, items)),
        4 if are_short(&items) => Some((PartKind::TwoByTwo, items)),
        _ => None,
    }
}

/// A long list of short points as two columns of about the same length, in order. None for a list that is not
/// long, or whose points need the width of the slide.
pub fn halves(words: &[Paragraph]) -> Option<(&[Paragraph], &[Paragraph])> {
    let first = words.iter().filter(|p| p.level.unwrap_or(0) == 0).count();
    let short = words
        .iter()
        .all(|p| said(p).chars().count() <= COLUMN_POINT);
    if first < 6 || !short {
        return None;
    }
    half_way(words).map(|at| words.split_at(at))
}

/// The same as `pick`, for a slide that comes after `alike` slides which all are a title and words: after two of
/// them the words are shown another way, when they can be without changing any. Then `two-columns` may be picked for
/// one piece of words: `halves` cuts it.
pub fn pick_after(title: &str, pieces: &[Piece], alike: usize) -> Pick {
    let picked = pick(title, pieces);
    if alike < ALIKE || picked.layout != "title-body" {
        return picked;
    }
    let mut left = pieces
        .iter()
        .filter(|p| !matches!(p, Piece::Words(words) if repeats(title, words)));
    let (Some(Piece::Words(words)), None) = (left.next(), left.next()) else {
        return picked;
    };
    if let Some(part) = other_part(words) {
        Pick {
            layout: "title-only",
            part: Some(part),
        }
    } else if halves(words).is_some() {
        Pick::layout("two-columns")
    } else {
        picked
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

/// The most points that are set larger, and the most characters of one.
const FEW_POINTS: usize = 4;
const LARGE_POINT: usize = 80;

/// What is alone under a title, larger when there is little of it: a sentence as a lead, a few short points in the
/// size of an agenda with its room between them. None for more than that, or in a theme with no such styles.
pub fn as_larger(theme: &Theme, paragraphs: &[Paragraph]) -> Option<Vec<Paragraph>> {
    let few = (2..=FEW_POINTS).contains(&paragraphs.len())
        && paragraphs.iter().all(|p| {
            p.list.is_some()
                && p.style.is_none()
                && p.level.unwrap_or(0) == 0
                && said(p).chars().count() <= LARGE_POINT
        });
    if few && theme.is_calm() && theme.text_style("agenda").is_some() {
        let larger = |p: &Paragraph| Paragraph {
            style: Some("agenda".to_owned()),
            ..p.clone()
        };
        return Some(paragraphs.iter().map(larger).collect());
    }
    as_lead(theme, paragraphs)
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

    #[test]
    fn a_third_slide_of_words_in_a_row_is_shown_another_way_when_its_words_allow_it() {
        let after = |words: &str, alike: usize| {
            let paragraphs = parse(words);
            let picked = pick_after("t", &[Piece::Words(&paragraphs)], alike);
            picked
                .part
                .map_or(picked.layout, |(kind, _)| kind.label())
                .to_owned()
        };
        let two = "- Bus: cheap and slow\n- Train: dear and fast";
        assert_eq!(after(two, 1), "title-body");
        assert_eq!(after(two, 2), "Comparison");
        let four = "- North: wool\n- South: wine\n- East: grain\n- West: fish";
        assert_eq!(after(four, 2), "2 by 2");
        let six = "- a\n- b\n- c\n- d\n- e\n- f";
        assert_eq!(after(six, 3), "two-columns");
        assert_eq!(after("73% of riders wear a helmet", 2), "Key number");
        // Nothing else fits these without changing them.
        assert_eq!(after("- a\n- b\n- c", 5), "title-body");
        assert_eq!(after("1. Cut\n2. Weld\n3. Paint", 2), "Steps");
        // A to-do would lose its tick.
        let mut ticked = parse(two);
        ticked[0].list_style = Some(crate::model::ListStyle::Check);
        let kept = pick_after("t", &[Piece::Words(&ticked)], 2);
        assert_eq!((kept.layout, kept.part), ("title-body", None));
    }

    #[test]
    fn a_few_short_points_are_set_larger_and_more_or_longer_ones_are_not() {
        let deck = crate::Engine::create("t", "Light", 1).expect("a deck");
        let style = |words: &str| {
            as_larger(&deck.deck().theme, &parse(words)).and_then(|p| p[0].style.clone())
        };
        assert_eq!(style("- a\n- b\n- c").as_deref(), Some("agenda"));
        assert_eq!(style("One line.").as_deref(), Some("lead"));
        assert_eq!(style("- a\n- b\n- c\n- d\n- e"), None);
        assert_eq!(style("- a\n  - under a"), None);
        assert_eq!(style(&format!("- a\n- {}", "long ".repeat(20))), None);
    }

    #[test]
    fn halves_hold_every_point_in_order() {
        let words = parse("- a\n- b\n  - under b\n- c\n- d\n- e\n- f");
        let (first, second) = halves(&words).expect("a long list");
        assert_eq!([first, second].concat(), words);
        assert_eq!(
            second[0].level.unwrap_or(0),
            0,
            "a point keeps what is under it"
        );
        assert!(halves(&parse("- a\n- b\n- c\n- d")).is_none());
    }
}
