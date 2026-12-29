//! Some blocks of a page on one place of a slide: what of them fits there at a size that can be read, as elements, and the
//! Markdown of what does not, for the next slide. Words are never set smaller than the smallest size of their style. What is cut
//! is cut between two blocks or two points of a list, and a block that is too long by itself between two of its rows, lines or
//! sentences, so what fits and what is left are together all that was given.

use serde::{Deserialize, Serialize};

use super::Block;
use super::build::{GAP, Sizes, element_of, split, text_element, text_paragraphs, wanted};
use super::cut::{Unit, cuts, units};
use crate::lint::estimate::text_size_scaled;
use crate::model::{Element, ListKind, Paragraph, Text, Theme};
use crate::resolve::Rect;
use crate::table_fit::{rows, suit_columns};
use crate::text_fit::ESTIMATE_SLACK;
use crate::units::points_to_units;

/// The smallest size of words, in points, when their style names none: lint says of anything smaller that it cannot be read.
const LEAST_WORDS_POINTS: f64 = 14.0;
/// The least heights, in slide units, that a picture and a formula can still be read at.
const LEAST_PICTURE: f64 = 120.0;
const LEAST_FORMULA: f64 = 48.0;
/// The smallest size of code when the theme names none, its line height, and the room round it.
const LEAST_CODE_POINTS: f64 = 12.0;
const CODE_LINE: f64 = 1.35;
const CODE_PAD: f64 = 24.0;

/// A block of a page as a person sees it (a list and a quote are one), and where it is.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct PagePart {
    /// The lines it is on: the first, and the one after the last.
    pub line: usize,
    pub end: usize,
    /// How many blocks (an item of a list is one) come before it.
    pub at: usize,
    pub blocks: Vec<Block>,
}

/// What to put where.
#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FitRequest {
    pub theme: Theme,
    pub markdown: String,
    /// The place: `x`, `y`, `w` and `h`.
    pub area: [f64; 4],
    /// The text style of the slot the words go in; `body` when absent.
    #[serde(default)]
    pub style: Option<String>,
    /// The list that the slot makes of its paragraphs.
    #[serde(default)]
    pub list: Option<ListKind>,
    #[serde(default)]
    pub sizes: Sizes,
    /// Put at least the first block there, however little room there is: on a slide of its own it has all there is.
    #[serde(default)]
    pub force: bool,
    /// Put all of it there, whether it fits or not: what is brought up to date stays in the box it has.
    #[serde(default)]
    pub all: bool,
}

/// An element, and the Markdown it was made from.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Made {
    pub markdown: String,
    pub element: Element,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize)]
pub struct PageFit {
    /// The words in one box, if there are any, then each picture, table, block of code and formula.
    pub made: Vec<Made>,
    /// The Markdown of what did not fit; empty when all of it did.
    pub rest: String,
}

/// The blocks of a page (without its frontmatter) as a person sees them, in order.
pub fn page_parts(body: &str) -> Vec<PagePart> {
    let mut out: Vec<PagePart> = Vec::new();
    let mut at = 0;
    for unit in units(body) {
        let count = unit.blocks.len();
        let goes_on = |part: &PagePart| match (part.blocks.first(), unit.blocks.first()) {
            (
                Some(Block::Item { ordered: first, .. }),
                Some(Block::Item { ordered, level, .. }),
            ) => *level > 0 || first == ordered,
            _ => false,
        };
        match out.last_mut().filter(|part| goes_on(part)) {
            Some(part) => {
                part.end = unit.end;
                part.blocks.extend(unit.blocks);
            }
            None => out.push(PagePart {
                line: unit.line,
                end: unit.end,
                at,
                blocks: unit.blocks,
            }),
        }
        at += count;
    }
    out
}

/// The number an item is written with, when it is a numbered one.
fn number_of(markdown: &str) -> Option<u32> {
    let digits: String = markdown
        .trim_start()
        .chars()
        .take_while(char::is_ascii_digit)
        .collect();
    digits.parse().ok()
}

struct Place<'a> {
    request: &'a FitRequest,
    area: Rect,
    style: &'a str,
}

impl Place<'_> {
    fn theme(&self) -> &Theme {
        &self.request.theme
    }

    /// The share of its size that words are shrunk to at the most.
    fn least_scale(&self) -> f64 {
        let theme = self.theme();
        let Some(style) = theme
            .text_style(self.style)
            .or_else(|| theme.text_style("body"))
            .filter(|s| s.size > 0.0)
        else {
            return 1.0;
        };
        (style.min_size.unwrap_or(LEAST_WORDS_POINTS) / style.size).clamp(0.0, 1.0)
    }

    /// The words as the paragraphs of the place: in a slot that makes a list they are its points, and in the title they are the title.
    fn paragraphs(&self, words: &[&Unit]) -> Vec<Paragraph> {
        let blocks: Vec<Block> = words.iter().flat_map(|u| u.blocks.clone()).collect();
        let mut out = text_paragraphs(&blocks);
        let title = matches!(self.style, "title" | "subtitle");
        for p in &mut out {
            if title {
                p.style = None;
            } else if p.list.is_none() && p.style.is_none() {
                p.list = self.request.list.clone();
            }
        }
        // A list that was cut goes on counting where it stopped.
        let mut at = 0;
        let mut counting = false;
        for unit in words {
            let top = matches!(
                unit.blocks.first(),
                Some(Block::Item {
                    ordered: true,
                    level: 0,
                    ..
                })
            );
            if top
                && !counting
                && let Some(n) = number_of(&unit.markdown).filter(|n| *n != 1)
                && let Some(p) = out.get_mut(at)
            {
                p.start = Some(n);
            }
            counting = top || (counting && unit.is_item());
            at += unit.blocks.len();
        }
        out
    }

    /// The least height a picture, a table, code or a formula can be read at in a column `w` wide.
    fn least(&self, block: &Block, w: f64) -> f64 {
        let tall = wanted(block, w, &self.request.sizes).1;
        match block {
            Block::Image { .. } => tall.min(LEAST_PICTURE),
            Block::Table { .. } => self
                .element(
                    block,
                    Rect {
                        w,
                        h: 1.0,
                        ..self.area
                    },
                )
                .map_or(0.0, |e| match e {
                    Element::Table(t) => rows(self.theme(), &t, w, 1.0).iter().sum(),
                    _ => 0.0,
                }),
            Block::Code { code, .. } => {
                let points = self
                    .theme()
                    .text_style("code")
                    .and_then(|s| s.min_size)
                    .unwrap_or(LEAST_CODE_POINTS);
                code.lines().count().max(1) as f64 * points_to_units(points) * CODE_LINE + CODE_PAD
            }
            _ => tall.min(LEAST_FORMULA),
        }
    }

    fn element(&self, block: &Block, r: Rect) -> Option<Element> {
        let mut made = [element_of(block, r)?];
        suit_columns(self.theme(), &mut made);
        let [element] = made;
        Some(element)
    }

    /// The units in the place; `None` when they do not fit there, unless they are `forced` to.
    fn lay(&self, units: &[Unit], forced: bool) -> Option<Vec<Made>> {
        let words: Vec<&Unit> = units.iter().filter(|u| u.is_words()).collect();
        let media: Vec<&Unit> = units.iter().filter(|u| u.media().is_some()).collect();
        let (words_area, media_area) = match (words.is_empty(), media.is_empty()) {
            (false, false) => split(self.area),
            _ => (self.area, self.area),
        };
        let mut out = Vec::new();
        if !words.is_empty() {
            let paragraphs = self.paragraphs(&words);
            let text = Text::from_paragraphs(paragraphs.clone());
            let tall = |scale| {
                text_size_scaled(self.theme(), self.style, &text, words_area.w, scale).height
            };
            if !forced && tall(self.least_scale()) > words_area.h * ESTIMATE_SLACK + 0.5 {
                return None;
            }
            // No taller than the words are at their full size, so that a box in the free place covers nothing else.
            let h = tall(1.0).ceil().min(words_area.h);
            let mut markdown = String::new();
            for (n, unit) in words.iter().enumerate() {
                if n > 0 {
                    let tight = unit.is_item() && words[n - 1].is_item();
                    markdown.push_str(if tight { "\n" } else { "\n\n" });
                }
                markdown.push_str(&unit.markdown);
            }
            out.push(Made {
                markdown,
                element: text_element(paragraphs, Rect { h, ..words_area }),
            });
        }
        out.extend(self.stack(&media, media_area, forced)?);
        Some(out)
    }

    /// Pictures and the like one under the other, each as tall as it would like to be, or all of them less so, down to the least.
    fn stack(&self, media: &[&Unit], area: Rect, forced: bool) -> Option<Vec<Made>> {
        if media.is_empty() {
            return Some(Vec::new());
        }
        let blocks: Vec<&Block> = media.iter().filter_map(|u| u.media()).collect();
        let least: Vec<f64> = blocks.iter().map(|b| self.least(b, area.w)).collect();
        let likes: Vec<f64> = blocks
            .iter()
            .zip(&least)
            .map(|(b, least)| wanted(b, area.w, &self.request.sizes).1.max(*least))
            .collect();
        let room = (area.h - GAP * (blocks.len() - 1) as f64).max(1.0);
        let (lowest, highest): (f64, f64) = (least.iter().sum(), likes.iter().sum());
        if !forced && lowest > room + 0.5 {
            return None;
        }
        // Between the least and what is liked, as far as the room goes; forced into less than the least, a share of that.
        let share = if highest > lowest {
            ((room - lowest) / (highest - lowest)).clamp(0.0, 1.0)
        } else {
            1.0
        };
        let squeeze = (room / lowest.max(1.0)).min(1.0);
        let mut y = area.y;
        let mut out = Vec::new();
        for (n, block) in blocks.iter().enumerate() {
            let h = (least[n] + (likes[n] - least[n]) * share) * squeeze;
            // A picture keeps its shape; the rest are as wide as the place.
            let w = match block {
                Block::Image { .. } => {
                    area.w * h / wanted(block, area.w, &self.request.sizes).1.max(1.0)
                }
                _ => area.w,
            };
            if let Some(element) = self.element(block, Rect { x: area.x, y, w, h }) {
                out.push(Made {
                    markdown: media[n].markdown.clone(),
                    element,
                });
            }
            y += h + GAP;
        }
        Some(out)
    }
}

/// What of the Markdown fits in the place, as elements, and what is left.
pub fn fit_on_slide(request: &FitRequest) -> PageFit {
    let [x, y, w, h] = request.area;
    let place = Place {
        request,
        area: Rect {
            x,
            y,
            w: w.max(1.0),
            h: h.max(1.0),
        },
        style: request.style.as_deref().unwrap_or("body"),
    };
    let all = units(&request.markdown);
    let whole = |made: Option<Vec<Made>>| PageFit {
        made: made.unwrap_or_default(),
        rest: String::new(),
    };
    if request.all {
        return whole(place.lay(&all, true));
    }
    let lines: Vec<&str> = request.markdown.lines().collect();
    let mut placed = 0;
    let mut made = Vec::new();
    while placed < all.len()
        && let Some(more) = place.lay(&all[..=placed], false)
    {
        made = more;
        placed += 1;
    }
    let Some(next) = all.get(placed) else {
        return whole(Some(made));
    };
    let left = |from: usize| -> String {
        // Only dividers are left: they say nothing.
        if all[from..]
            .iter()
            .all(|u| matches!(u.blocks.first(), Some(Block::Rule)))
        {
            return String::new();
        }
        lines[all[from].line..].join("\n").trim_end().to_owned()
    };
    if !all[..placed].iter().all(Unit::leads) {
        // A heading is not left alone at the foot, away from what it is the heading of.
        let kept = placed - all[..placed].iter().rev().take_while(|u| u.leads()).count();
        if kept < placed {
            made = place.lay(&all[..kept], false).unwrap_or_default();
        }
        return PageFit {
            made,
            rest: left(kept),
        };
    }
    // Nothing but headings so far: as much of the next block as fits goes with them.
    let with = |head: &str, forced: bool| {
        let mut some = all[..placed].to_vec();
        some.extend(units(head));
        place.lay(&some, forced)
    };
    let after = |tail: &str| {
        let more = if placed + 1 < all.len() {
            left(placed + 1)
        } else {
            String::new()
        };
        format!("{tail}\n\n{more}").trim_end().to_owned()
    };
    let ways = cuts(next);
    for way in &ways {
        let fits = way.partition_point(|(head, _)| with(head, false).is_some());
        if let Some((head, tail)) = fits.checked_sub(1).and_then(|n| way.get(n)) {
            return PageFit {
                made: with(head, false).unwrap_or_default(),
                rest: after(tail),
            };
        }
    }
    if request.force {
        return PageFit {
            made: place.lay(&all[..=placed], true).unwrap_or_default(),
            rest: if placed + 1 < all.len() {
                left(placed + 1)
            } else {
                String::new()
            },
        };
    }
    PageFit {
        made: Vec::new(),
        rest: left(0),
    }
}
