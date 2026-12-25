//! The ways the words and pictures under a title are set out: one large line, steps, a timeline, a table under a
//! sentence, a picture beside the words. Which one some content gets is `choose`'s to say; here each is made, and
//! refused when it does not fit the content, so nothing on a page is ever left out to suit a look.

use serde::{Deserialize, Serialize};
use serde_json::Value;

use super::Block;
use super::beside::{beside, inside, row, shape};
use super::build::{Sizes, contents, element_of, is_media, media_elements, text_element};
use super::text_paragraphs;
use crate::arrange::{are_dates, are_explained, are_short, entries, figure, halves, quotation};
use crate::composites::insets;
use crate::model::{Element, ListKind, Paragraph, Run, Text, Theme};
use crate::parts::{self, PartItem, PartKind};
use crate::resolve::Rect;
use crate::table_fit::suit_columns;
use crate::text_fit::{ESTIMATE_SLACK, needed_height};

/// The longest sentence that stands over a part, a table or code, in characters.
const LEAD_LINE: usize = 140;
/// The space under that sentence.
const UNDER_LEAD: f64 = 28.0;
/// The same in a box of words, in points.
const AFTER_LEAD: f64 = 18.0;
/// How tall the rows of a table get when there is room, so that a short one does not huddle under the title.
const TALL_ROW: f64 = 54.0;
/// How far down its room a quotation begins, as a share of it.
const QUOTE_DOWN: f64 = 0.12;
/// The space between two columns.
const GUTTER: f64 = 48.0;

/// How what is under a title is set out.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Form {
    /// The words in one box, with the pictures and tables beside it.
    Text,
    /// One short sentence, larger than a point.
    Lead,
    /// A few short points, larger and with more room between them.
    Large,
    /// A quotation and who said it.
    Quote,
    /// A figure and what it counts.
    KeyNumber,
    Steps,
    Timeline,
    Comparison,
    TwoByTwo,
    /// A long list of short points in two columns.
    Columns,
    /// Points that each say something about a name, as a table.
    Rows,
    /// A table, code or a formula as wide as the slide allows, under a sentence if there is one.
    Wide,
    /// The words at the left, a picture at the right.
    Beside,
    /// One picture, as large as it gets.
    Picture,
    /// Two or three pictures in a row, equally tall.
    Pictures,
}

impl Form {
    /// Its name in the deck's file.
    pub fn name(self) -> String {
        match serde_json::to_value(self) {
            Ok(Value::String(name)) => name,
            _ => String::new(),
        }
    }

    /// The form called `name`; none for one a later version made.
    pub fn named(name: &str) -> Option<Form> {
        serde_json::from_value(Value::String(name.to_owned())).ok()
    }

    /// Whether what it makes stands exactly on the edges of its room, with no space of its own around the words.
    pub(super) fn is_flush(self) -> bool {
        !matches!(self, Form::Text | Form::Lead | Form::Large | Form::Beside)
    }

    pub(super) fn of_part(kind: PartKind) -> Option<Form> {
        Some(match kind {
            PartKind::Steps => Form::Steps,
            PartKind::Timeline => Form::Timeline,
            PartKind::Comparison => Form::Comparison,
            PartKind::TwoByTwo => Form::TwoByTwo,
            PartKind::Quote => Form::Quote,
            PartKind::KeyNumber => Form::KeyNumber,
            PartKind::Agenda | PartKind::Team => return None,
        })
    }
}

pub(super) fn chars(paragraphs: &[Paragraph]) -> usize {
    paragraphs
        .iter()
        .flat_map(|p| &p.runs)
        .map(|r| r.t.chars().count())
        .sum()
}

/// A short sentence at the head of a list, a table or a picture, and what comes after it.
pub(super) fn after_lead(blocks: &[Block]) -> Option<(&Block, &[Block])> {
    let (first, rest) = blocks.split_first()?;
    let Block::Paragraph { runs } = first else {
        return None;
    };
    let short = runs.iter().map(|r| r.t.chars().count()).sum::<usize>() <= LEAD_LINE;
    let one_thing =
        rest.iter().all(|b| matches!(b, Block::Item { .. })) || rest.iter().all(is_media);
    (short && !rest.is_empty() && one_thing).then_some((first, rest))
}

/// Words with no space around them, so that they stand on the edge everything else stands on.
fn flush(paragraphs: Vec<Paragraph>, r: Rect) -> Element {
    let mut element = text_element(paragraphs, r);
    if let Element::Text(t) = &mut element {
        t.text.insets = Some(insets(0.0, 0.0, 0.0, 0.0));
    }
    element
}

fn styled(paragraphs: Vec<Paragraph>, style: &str) -> Vec<Paragraph> {
    paragraphs
        .into_iter()
        .map(|p| Paragraph {
            style: Some(style.to_owned()),
            ..p
        })
        .collect()
}

/// Puts the sentence before the rest, if there is one, at the top of `area`; the rest and the room left for it.
fn under_lead<'a>(
    theme: &Theme,
    blocks: &'a [Block],
    area: Rect,
    out: &mut Vec<Element>,
) -> (&'a [Block], Rect) {
    let Some((lead, rest)) = after_lead(blocks) else {
        return (blocks, area);
    };
    let words = text_paragraphs(std::slice::from_ref(lead));
    let tall = |style: &str| {
        let text = Text {
            insets: Some(insets(0.0, 0.0, 0.0, 0.0)),
            ..Text::from_paragraphs(styled(words.clone(), style))
        };
        needed_height(theme, style, &text, area.w)
    };
    // Larger than a point while it takes one line; a longer one is as large as the words under it.
    let one_line = theme
        .text_style("lead")
        .map(|s| crate::units::points_to_units(s.size) * 1.6);
    let style = if one_line.is_some_and(|most| tall("lead") <= most) {
        "lead"
    } else {
        "body"
    };
    let h = tall(style).min(area.h * 0.4).ceil();
    out.push(flush(styled(words, style), Rect { h, ..area }));
    let taken = h + UNDER_LEAD;
    (
        rest,
        Rect {
            y: area.y + taken,
            h: (area.h - taken).max(1.0),
            ..area
        },
    )
}

/// A list as entries, when making entries of it loses nothing: a to-do would lose its tick.
fn points(blocks: &[Block]) -> Option<Vec<PartItem>> {
    let list = blocks
        .iter()
        .all(|b| matches!(b, Block::Item { checked: None, .. }));
    list.then(|| entries(&text_paragraphs(blocks)))?
}

/// Whether some words are a quotation and not a sentence that begins with a word in quotation marks.
fn is_quoted(blocks: &[Block], quote: &PartItem) -> bool {
    match blocks {
        [Block::Quote { callout: None, .. }] => true,
        // A second quotation is not who said the first.
        [
            Block::Quote { callout: None, .. },
            Block::Quote { runs, .. } | Block::Paragraph { runs },
        ] => super::plain(runs)
            .trim_start()
            .starts_with(['\u{2014}', '\u{2013}', '-']),
        [Block::Paragraph { .. }] => quote
            .title
            .trim_end_matches(['.', ',', ' '])
            .ends_with(['"', '\u{201d}', '\u{2019}', '\u{bb}', '\u{201c}']),
        _ => false,
    }
}

/// The part a form is, with its entries, when these words make one.
fn part_items(form: Form, blocks: &[Block]) -> Option<(PartKind, Vec<PartItem>)> {
    match form {
        Form::Quote => {
            let quote = quotation(&text_paragraphs(blocks))?;
            is_quoted(blocks, &quote).then(|| (PartKind::Quote, vec![quote]))
        }
        Form::KeyNumber => {
            let [
                Block::Paragraph { runs }
                | Block::Item {
                    checked: None,
                    runs,
                    ..
                },
            ] = blocks
            else {
                return None;
            };
            // Read as a point, so that a link or a formula in it is seen and kept.
            entries(&[Paragraph {
                runs: runs.clone(),
                list: Some(ListKind::Bullet),
                ..Paragraph::plain("")
            }])?;
            let (number, what) = figure(&super::plain(runs))?;
            Some((
                PartKind::KeyNumber,
                vec![PartItem::new(&number, Some(&what))],
            ))
        }
        Form::Steps | Form::Timeline | Form::Comparison | Form::TwoByTwo => {
            let items = points(blocks)?;
            let numbered = blocks
                .iter()
                .all(|b| !matches!(b, Block::Item { level: 0, ordered, .. } if !ordered));
            let n = items.len();
            let (kind, fits) = match form {
                Form::Steps => (
                    PartKind::Steps,
                    numbered && (3..=5).contains(&n) && are_short(&items),
                ),
                Form::Timeline => (
                    PartKind::Timeline,
                    (3..=6).contains(&n) && are_dates(&items) && are_short(&items),
                ),
                Form::Comparison => (
                    PartKind::Comparison,
                    !numbered && n == 2 && are_explained(&items),
                ),
                _ => (
                    PartKind::TwoByTwo,
                    !numbered && n == 4 && are_explained(&items) && are_short(&items),
                ),
            };
            fits.then_some((kind, items))
        }
        _ => None,
    }
}

/// Points that explain a name each, as a table without a header.
fn rows(blocks: &[Block]) -> Option<Block> {
    let items = points(blocks)?;
    let numbered = blocks
        .iter()
        .any(|b| matches!(b, Block::Item { ordered: true, .. }));
    if numbered || !(3..=8).contains(&items.len()) || !are_explained(&items) || !are_short(&items) {
        return None;
    }
    let cell = |words: &str, bold: bool| {
        vec![Run {
            bold,
            ..Run::plain(words)
        }]
    };
    Some(Block::Table {
        header: false,
        rows: items
            .iter()
            .map(|i| {
                let said = i.text.as_deref().unwrap_or_default().replace('\n', ", ");
                vec![cell(&i.title, true), cell(&said, false)]
            })
            .collect(),
    })
}

/// A few short points, larger; None when they would not fit at that size.
fn large(theme: &Theme, blocks: &[Block], area: Rect) -> Option<Vec<Element>> {
    if !theme.is_calm()
        || theme.text_style("agenda").is_none()
        || theme.text_style("lead").is_none()
    {
        return None;
    }
    let list = after_lead(blocks).map_or(blocks, |(_, rest)| rest);
    let few = list.len() <= 4
        && list.iter().all(|b| {
            matches!(b, Block::Item { level: 0, runs, .. }
                if runs.iter().map(|r| r.t.chars().count()).sum::<usize>() <= 80)
        });
    if !few || list.is_empty() {
        return None;
    }
    let paragraphs: Vec<Paragraph> = text_paragraphs(blocks)
        .into_iter()
        .map(|p| {
            let is_point = p.list.is_some();
            Paragraph {
                style: Some(if is_point { "agenda" } else { "lead" }.to_owned()),
                space_after: (!is_point).then_some(AFTER_LEAD),
                ..p
            }
        })
        .collect();
    let element = text_element(paragraphs, area);
    let fits = element
        .text()
        .is_some_and(|t| needed_height(theme, "agenda", t, area.w) <= area.h * ESTIMATE_SLACK);
    fits.then(|| vec![element])
}

/// Tables, code and formulas in `room`; a table alone in it has taller rows while there is room for them.
fn wide(blocks: &[Block], room: Rect, sizes: &Sizes) -> Vec<Element> {
    if let [table @ Block::Table { rows, .. }] = blocks {
        let h = (rows.len().max(1) as f64 * TALL_ROW).min(room.h);
        return element_of(table, Rect { h, ..room }).into_iter().collect();
    }
    media_elements(blocks, room, sizes)
}

/// What the blocks are as `form`, in `area`; `places` are the two boxes the slide's layout has for words and a
/// picture. None when the form does not fit what there is.
pub fn make(
    theme: &Theme,
    form: Form,
    blocks: &[Block],
    area: Rect,
    places: Option<(Rect, Rect)>,
    sizes: &Sizes,
) -> Option<Vec<Element>> {
    let has_media = blocks.iter().any(is_media);
    let mut out = Vec::new();
    let mut made = match form {
        Form::Text => contents(blocks, area, sizes),
        Form::Lead => {
            let words = text_paragraphs(blocks);
            let plain = words.iter().all(|p| p.list.is_none() && p.style.is_none());
            if has_media || !plain || chars(&words) > 200 || theme.text_style("lead").is_none() {
                return None;
            }
            vec![text_element(styled(words, "lead"), area)]
        }
        Form::Large => {
            if has_media {
                return None;
            }
            large(theme, blocks, area)?
        }
        Form::Columns => {
            let (rest, room) = under_lead(theme, blocks, area, &mut out);
            if !rest.iter().all(|b| matches!(b, Block::Item { .. })) {
                return None;
            }
            // Named in both, so that the two columns are always set in one size.
            let words = styled(text_paragraphs(rest), "body");
            let (first, second) = halves(&words)?;
            let w = (room.w - GUTTER) / 2.0;
            out.push(flush(first.to_vec(), Rect { w, ..room }));
            out.push(flush(
                second.to_vec(),
                Rect {
                    x: room.x + w + GUTTER,
                    w,
                    ..room
                },
            ));
            out
        }
        Form::Rows => {
            let (rest, room) = under_lead(theme, blocks, area, &mut out);
            out.extend(wide(&[rows(rest)?], room, sizes));
            out
        }
        Form::Wide => {
            let (rest, room) = under_lead(theme, blocks, area, &mut out);
            if rest.is_empty()
                || !rest
                    .iter()
                    .all(|b| is_media(b) && !matches!(b, Block::Image { .. }))
            {
                return None;
            }
            out.extend(wide(rest, room, sizes));
            out
        }
        Form::Beside => beside(theme, blocks, area, places, sizes)?,
        Form::Picture => match blocks {
            [Block::Image { src, .. }] => {
                vec![element_of(&blocks[0], inside(area, shape(src, sizes)))?]
            }
            _ => return None,
        },
        Form::Pictures => {
            let (rest, room) = under_lead(theme, blocks, area, &mut out);
            out.extend(row(rest, room, sizes)?);
            out
        }
        Form::Quote | Form::KeyNumber => {
            let (kind, items) = part_items(form, blocks)?;
            let down = if form == Form::Quote {
                area.h * QUOTE_DOWN
            } else {
                0.0
            };
            let place = Rect {
                y: area.y + down,
                h: area.h - down,
                ..area
            };
            parts::part(theme, kind, &items, place).children().to_vec()
        }
        Form::Steps | Form::Timeline | Form::Comparison | Form::TwoByTwo => {
            let (rest, room) = under_lead(theme, blocks, area, &mut out);
            let (kind, items) = part_items(form, rest)?;
            out.extend(
                parts::part(theme, kind, &items, room)
                    .children()
                    .iter()
                    .cloned(),
            );
            out
        }
    };
    suit_columns(theme, &mut made);
    Some(made)
}
