//! Which form and layout the content of a slide gets, and the same content set out again when its page changes. A
//! slide is made and updated by the same functions, so an update never gives it a look its first version did not have
//! without a reason in the words.

use super::beside::fills;
use super::form::after_lead;
use super::{Block, Form, Sizes, contents, make, text_paragraphs};
use crate::arrange::{Before as Earlier, Pick, Piece, few_points, pick_after, repeats};
use crate::model::{Element, Layout, Size, Theme};
use crate::parts::{self, Points};
use crate::resolve::Rect;

/// The space a text box keeps between its edge and its words, across and down.
const ACROSS: f64 = 9.6;
const DOWN: f64 = 4.8;

/// Where on a slide of some layout its content goes.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Room {
    pub area: Rect,
    /// The boxes for words and for a picture, on a layout that has both.
    pub places: Option<(Rect, Rect)>,
}

fn slot(theme: &Theme, layout: &str, role: &str) -> Option<Rect> {
    theme.layout(layout)?.placeholder(role).map(|d| Rect {
        x: d.x,
        y: d.y,
        w: d.w,
        h: d.h,
    })
}

fn around(a: Rect, b: Rect) -> Rect {
    let (x, y) = (a.x.min(b.x), a.y.min(b.y));
    Rect {
        x,
        y,
        w: (a.x + a.w).max(b.x + b.w) - x,
        h: (a.y + a.h).max(b.y + b.h) - y,
    }
}

/// A room for something flush made into one for a box that keeps space around its words, and the other way round.
fn grown(r: Rect, by: f64) -> Rect {
    Rect {
        x: r.x - ACROSS * by,
        y: r.y - DOWN * by,
        w: (r.w + 2.0 * ACROSS * by).max(1.0),
        h: (r.h + 2.0 * DOWN * by).max(1.0),
    }
}

impl Room {
    /// The room `form` has on a slide with this layout.
    pub fn of(theme: &Theme, size: &Size, layout: &str, form: Form) -> Room {
        let whole = parts::room(theme, (size.w, size.h));
        let slot = |role: &str| slot(theme, layout, role);
        let places = slot("body").zip(slot("image"));
        let area = match form {
            Form::Picture => slot("image").unwrap_or(whole),
            Form::Beside if places.is_some() => places.map_or(whole, |(a, b)| around(a, b)),
            _ if form.is_flush() => whole,
            _ => slot("body")
                .or_else(|| slot("label"))
                .unwrap_or_else(|| grown(whole, 1.0)),
        };
        Room { area, places }
    }

    /// The same room when the content was moved or stretched to `at`.
    fn moved(self, at: Rect) -> Room {
        let from = self.area;
        let (sx, sy) = (at.w / from.w.max(1.0), at.h / from.h.max(1.0));
        let carry = |r: Rect| Rect {
            x: at.x + (r.x - from.x) * sx,
            y: at.y + (r.y - from.y) * sy,
            w: r.w * sx,
            h: r.h * sy,
        };
        Room {
            area: at,
            places: self.places.map(|(a, b)| (carry(a), carry(b))),
        }
    }
}

/// The blocks without a first sentence that only says the title again. What is only that sentence stays: whoever
/// asks says what to do with it.
pub fn shown<'a>(title: &str, blocks: &'a [Block]) -> &'a [Block] {
    match blocks.split_first() {
        Some((first, rest))
            if !rest.is_empty() && only_repeats(title, std::slice::from_ref(first)) =>
        {
            rest
        }
        _ => blocks,
    }
}

/// Whether all there is only says the title again, and links nowhere.
fn only_repeats(title: &str, blocks: &[Block]) -> bool {
    match blocks {
        [Block::Paragraph { runs } | Block::Item { runs, .. }] => {
            runs.iter().all(|r| r.link.is_none()) && repeats(title, &text_paragraphs(blocks))
        }
        _ => false,
    }
}

/// What the arranging rules pick for these blocks.
fn picked(title: &str, blocks: &[Block], alike: usize) -> Pick {
    let words = text_paragraphs(blocks);
    let mut pieces = Vec::new();
    if !words.is_empty() {
        pieces.push(Piece::Words(&words));
    }
    pieces.extend(blocks.iter().filter_map(|b| match b {
        Block::Image { .. } => Some(Piece::Picture),
        Block::Table { .. } => Some(Piece::Table),
        Block::Code { .. } | Block::Math { .. } => Some(Piece::Code),
        _ => None,
    }));
    pick_after(title, &pieces, alike)
}

/// The layouts and forms that suit the blocks, best first. The last always fits.
fn suited(
    title: &str,
    blocks: &[Block],
    earlier: &Earlier,
    sizes: &Sizes,
    theme: &Theme,
) -> Vec<(&'static str, Form)> {
    let alike = earlier.alike;
    let whole = picked(title, blocks, alike);
    // A sentence before a list or a table says what it is about; the look is the list's.
    let under = after_lead(blocks).map(|(_, rest)| picked(title, rest, alike));
    let mut out = Vec::new();
    for (pick, led) in std::iter::once((&whole, false)).chain(under.iter().map(|p| (p, true))) {
        let part = pick
            .part
            .as_ref()
            .and_then(|(kind, _)| Form::of_part(*kind));
        match pick.layout {
            _ if let Some(form) = part => out.push(("title-only", form)),
            "big-number" if !led => out.push(("big-number", Form::Lead)),
            // The title stays, so the quotation goes under it as a part and not on the layout of a quotation alone.
            "quote" if !led => out.push(("title-only", Form::Quote)),
            "two-columns" => out.push(("title-only", Form::Columns)),
            "table" => out.push((if led { "title-only" } else { "table" }, Form::Wide)),
            "code" => out.push(("title-only", Form::Wide)),
            "image-caption" if !led => out.push(("image-caption", Form::Picture)),
            "title-image" if !led => {
                let place = slot(theme, "title-image", "image");
                let one = blocks.iter().find_map(|b| match b {
                    Block::Image { src, .. } => Some(src),
                    _ => None,
                });
                // A picture of another shape stands whole under the title.
                if let (Some(src), Some(place)) = (one, place)
                    && fills(src, sizes, place)
                {
                    out.push(("title-image", Form::Beside));
                }
                out.push(("title-only", Form::Pictures));
                out.push(("title-body", Form::Beside));
            }
            _ => {}
        }
    }
    // Several pictures under one sentence stand in a row; one stands beside it.
    if after_lead(blocks).is_some_and(|(_, rest)| rest.len() > 1) {
        out.push(("title-only", Form::Wide));
    }
    let words = text_paragraphs(blocks);
    if few_points(&words).is_some() && !super::has_media(blocks) {
        out.extend(earlier.turns.iter().flat_map(|look| match look {
            // What is too long to be set larger is a list all the same.
            Points::List => vec![("title-body", Form::Large), ("title-body", Form::Text)],
            Points::Lines => vec![("title-only", Form::Lines)],
            Points::Fields => vec![("title-only", Form::Fields)],
        }));
    }
    if alike >= 2 {
        out.push(("title-only", Form::Rows));
    }
    out.extend([
        ("title-body", Form::Lead),
        ("title-body", Form::Large),
        ("title-body", Form::Text),
    ]);
    out
}

/// The layout of the theme that does what our own `name` does: that one, or in a theme that came from somewhere else (a
/// PowerPoint file) the first with a title and the slot `name` is for, else with a title, else the first there is.
fn standing_in<'t>(theme: &'t Theme, name: &'t str) -> &'t str {
    if theme.layout(name).is_some() {
        return name;
    }
    let with = |fits: &dyn Fn(&Layout) -> bool| {
        theme
            .layouts
            .iter()
            .find(|l| l.placeholder("title").is_some() && fits(l))
    };
    let meant = if name == "section" {
        with(&|l| l.name.starts_with("section"))
    } else {
        with(&|l| l.placeholder("body").is_some())
    };
    meant
        .or_else(|| with(&|l| l.placeholders.len() == 1))
        .or_else(|| with(&|_| true))
        .or_else(|| theme.layouts.first())
        .map_or(name, |l| l.name.as_str())
}

/// The layout and the form of a slide called `title` that shows `blocks`, after the slides
/// that `earlier` tells of. Nothing to show, or only the title again, is a section.
pub fn choose<'t>(
    theme: &'t Theme,
    size: &Size,
    title: &str,
    blocks: &[Block],
    earlier: &Earlier,
    sizes: &Sizes,
) -> (&'t str, Option<Form>) {
    if blocks.iter().all(|b| matches!(b, Block::Rule)) || only_repeats(title, blocks) {
        return (standing_in(theme, "section"), None);
    }
    let blocks = shown(title, blocks);
    let words = standing_in(theme, "title-body");
    suited(title, blocks, earlier, sizes, theme)
        .into_iter()
        .map(|(layout, form)| match layout {
            "title-body" => (words, form),
            _ => (layout, form),
        })
        .filter(|(layout, _)| theme.layout(layout).is_some())
        .find(|(layout, form)| {
            let room = Room::of(theme, size, layout, *form);
            make(theme, *form, blocks, room.area, room.places, sizes).is_some()
        })
        .map_or((words, Some(Form::Text)), |(layout, form)| {
            (layout, Some(form))
        })
}

/// Content that is on a slide, to be set out again.
pub struct Before<'a> {
    pub title: &'a str,
    pub layout: &'a str,
    /// The name of its form; none when an earlier version made it, or its layout was named.
    pub form: Option<&'a str>,
    /// Where it is, and whether it is one table or picture, which is only as large as it has to be.
    pub at: Rect,
    pub alone: bool,
}

/// The same content from the page as it is now: in the form it had while that fits, else in the one that suits it
/// best. The form it got, where it stands and its elements.
pub fn remake(
    theme: &Theme,
    size: &Size,
    before: &Before,
    blocks: &[Block],
    sizes: &Sizes,
) -> (Option<Form>, Rect, Vec<Element>) {
    let Some(name) = before.form else {
        return (None, before.at, contents(blocks, before.at, sizes));
    };
    let blocks = shown(before.title, blocks);
    let had = Form::named(name);
    let mut at = before.at;
    if let Some(form) = had.filter(|_| before.alone) {
        let room = Room::of(theme, size, before.layout, form).area;
        if fills_across(at, room) {
            at = room;
        }
    }
    let mut was_flush = had.is_none_or(Form::is_flush);
    // On a layout that shares the slide between words and a picture, what is no longer that has the words' share.
    let shared = Room::of(theme, size, before.layout, Form::Beside);
    let words = (had == Some(Form::Beside))
        .then(|| shared.moved(at).places)
        .flatten()
        .map(|(words, _)| words);
    let forms = had.into_iter().chain(
        suited(before.title, blocks, &Earlier::default(), sizes, theme)
            .into_iter()
            .map(|(_, form)| form),
    );
    for form in forms {
        if let Some(words) = words.filter(|_| form != Form::Beside) {
            (at, was_flush) = (words, false);
        }
        let area = match (was_flush, form.is_flush()) {
            (true, false) => grown(at, 1.0),
            (false, true) => grown(at, -1.0),
            _ => at,
        };
        let room = Room::of(theme, size, before.layout, form).moved(area);
        if let Some(made) = make(theme, form, blocks, area, room.places, sizes)
            && !made.is_empty()
        {
            return (Some(form), area, made);
        }
    }
    (Some(Form::Text), at, Vec::new())
}

/// Whether a box is in `room` and as wide or as tall as it: where a table or a picture is put at first.
fn fills_across(at: Rect, room: Rect) -> bool {
    let near = |a: f64, b: f64| (a - b).abs() < 0.6;
    let is_in = at.x >= room.x - 0.6
        && at.y >= room.y - 0.6
        && at.x + at.w <= room.x + room.w + 0.6
        && at.y + at.h <= room.y + room.h + 0.6;
    is_in && (near(at.w, room.w) || near(at.h, room.h))
}
