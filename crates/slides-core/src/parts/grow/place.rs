//! Sharing the room of a part again, and moving the pieces of its items to their new places. Pieces
//! are moved and resized, never drawn anew, so whatever was changed about them by hand stays.

use super::shape::Row;
use crate::model::{Element, Text, Theme};
use crate::ops::geometry::{remap, set_rect};
use crate::parts::PartKind;
use crate::parts::kinds::LEAST_DATE;
use crate::resolve::Rect;
use crate::units::points_to_units;

/// The narrowest an item side by side may be.
const LEAST: f64 = 60.0;
/// The largest picture of a person, and the space between it and the name.
const PORTRAIT: f64 = 220.0;
const UNDER_PORTRAIT: f64 = 14.0;
/// The space between a heading and the words under it.
const UNDER: f64 = 6.0;

/// Where a piece is, along the way the items follow each other and across it.
#[derive(Clone, Copy, Debug)]
pub(super) struct Spot {
    pub main: f64,
    pub len: f64,
    pub cross: f64,
    pub deep: f64,
}

pub(super) fn spot(e: &Element, down: bool) -> Spot {
    let (x, y, w, h) = e.base().rect().unwrap_or_default();
    let (main, len, cross, deep) = if down { (y, h, x, w) } else { (x, w, y, h) };
    Spot {
        main,
        len,
        cross,
        deep,
    }
}

pub(super) fn put(e: &mut Element, down: bool, s: Spot) {
    let (x, y, w, h) = if down {
        (s.cross, s.main, s.deep, s.len)
    } else {
        (s.main, s.cross, s.len, s.deep)
    };
    let new = Rect { x, y, w, h };
    if matches!(e, Element::Group(_)) {
        let (x, y, w, h) = e.base().rect().unwrap_or_default();
        remap(e, Rect { x, y, w, h }, new, 0.0);
    } else {
        set_rect(e, new);
    }
}

/// How `n` items share the room.
#[derive(Clone, Copy, Debug)]
pub(super) struct Share {
    pub pitch: f64,
    pub size: f64,
}

/// The room of the items as it is, shared by `n` of them. `right` is the edge of the slide.
pub(super) fn share(row: &Row, n: usize, right: f64) -> Share {
    let gap = row.pitch - row.size;
    let room = |slots: usize| slots as f64 * row.pitch - gap;
    let was = row.cells.len();
    // One or two people keep the places of three, as when they were put down.
    let three = row.kind == PartKind::Team && row.start + room(3) <= right + 1.0;
    let (from, to) = if three {
        (was.max(3), n.max(3))
    } else {
        (was, n)
    };
    let pitch = (room(from) + gap) / to as f64;
    Share {
        pitch,
        size: pitch - gap,
    }
}

/// The height of a line of `text`, in the largest type it holds.
pub(super) fn line_of(theme: &Theme, text: &Text) -> f64 {
    let Some(p) = text.paragraphs.first() else {
        return points_to_units(22.0) * 1.2;
    };
    let style = p
        .style
        .as_deref()
        .and_then(|name| theme.text_style(name))
        .or_else(|| theme.text_style("body"));
    let own = p.runs.iter().filter_map(|r| r.size).reduce(f64::max);
    let size = own.or(style.map(|s| s.size)).unwrap_or(22.0);
    let spacing = p.line_spacing.or(style.and_then(|s| s.line_spacing));
    points_to_units(size) * spacing.unwrap_or(1.2)
}

fn title_line(theme: &Theme, children: &[Element], row: &Row) -> f64 {
    row.cells
        .iter()
        .filter_map(|c| children[c.title].text())
        .map(|t| line_of(theme, t))
        .fold(1.0, f64::max)
}

/// Whether so many items can still be read in the room.
pub(super) fn fits(theme: &Theme, children: &[Element], row: &Row, share: Share) -> bool {
    if row.down {
        share.pitch >= title_line(theme, children, row) * 0.95
    } else {
        share.size >= LEAST
    }
}

/// Whether a timeline of `n` dates in `room` is drawn the other way from how it stands: down when
/// its dates would be too narrow to read side by side, across when they no longer are.
pub(super) fn turns(
    theme: &Theme,
    children: &[Element],
    row: &Row,
    share: Share,
    room: Rect,
    n: usize,
) -> bool {
    if row.kind != PartKind::Timeline || row.by_turns {
        return false;
    }
    if !row.down {
        let line = title_line(theme, children, row);
        return row.size >= LEAST_DATE && share.size < LEAST_DATE && room.h / n as f64 >= line;
    }
    let gap = 36.0;
    let each = |n: usize| (room.w + gap) / n as f64 - gap;
    each(row.cells.len()) < LEAST_DATE && each(n) >= LEAST_DATE
}

/// What changes across the items when their width does: pictures that filled their column, and
/// headings that take a second line or no longer need one.
struct Across {
    /// The height of a heading's line, and how much of it is added to every heading.
    head: f64,
    /// How much larger the pictures are, and how much further down what is under them stands.
    picture: f64,
    under: f64,
}

fn across(theme: &Theme, children: &[Element], row: &Row, share: Share, kept: &[usize]) -> Across {
    let mut out = Across {
        head: 0.0,
        picture: 1.0,
        under: 0.0,
    };
    if row.down || row.by_turns {
        return out;
    }
    let line = title_line(theme, children, row);
    let titles: Vec<&Element> = kept
        .iter()
        .map(|i| &children[row.cells[*i].title])
        .collect();
    let deep = titles
        .iter()
        .map(|e| spot(e, false).deep)
        .fold(0.0, f64::max);
    let lines = (deep / line).round();
    if (1.0..=2.0).contains(&lines) && (deep - lines * line).abs() < 2.0 {
        let long = |e: &&Element| {
            e.text()
                .is_some_and(|t| t.plain_text().chars().count() as f64 * line * 0.42 > share.size)
        };
        let needed = if titles.iter().any(long) { 2.0 } else { 1.0 };
        out.head = (needed - lines) * line;
    }
    if row.kind != PartKind::Team {
        return out;
    }
    let marks: Vec<Spot> = row
        .cells
        .iter()
        .filter_map(|c| Some(spot(&children[c.mark?], false)))
        .collect();
    let largest = |of: fn(&Spot) -> f64| marks.iter().map(of).fold(0.0, f64::max);
    let (wide, high) = (largest(|s| s.len), largest(|s| s.deep));
    if wide < 1.0 {
        return out;
    }
    let filled = wide >= row.size - 1.0 || wide >= PORTRAIT - 1.0;
    let to = if filled {
        // As large as the column, while the name and two lines still stand under it.
        let top = marks.iter().map(|s| s.cross).fold(f64::INFINITY, f64::min);
        let ends = row.cells.iter().flat_map(|c| [Some(c.title), c.body]);
        let bottom = ends
            .flatten()
            .map(|at| spot(&children[at], false))
            .map(|s| s.cross + s.deep)
            .fold(0.0, f64::max);
        let body = row.cells.iter().find_map(|c| children[c.body?].text());
        let words = body.map_or(0.0, |t| UNDER + line_of(theme, t) * 2.0);
        let room = bottom - top - deep - out.head - words - UNDER_PORTRAIT;
        share.size.min(wide.max(PORTRAIT)).min(room.max(24.0))
    } else {
        wide.min(share.size)
    };
    out.picture = to / wide;
    out.under = (out.picture - 1.0) * high;
    out
}

/// Moves the pieces of the kept items to where they stand among the new number. `moves` says which
/// item goes to which place, with its pieces: an item that was made just now goes with the item it
/// was made from.
pub(super) fn settle(
    theme: &Theme,
    children: &mut [Element],
    row: &Row,
    share: Share,
    moves: &[(Vec<usize>, usize, usize)],
) {
    let kept: Vec<usize> = moves.iter().map(|m| m.1).collect();
    let change = across(theme, children, row, share, &kept);
    let grows = share.size / row.size;
    // Dates above and below their line change sides with their place in it.
    let sides: Vec<(f64, f64)> = row
        .cells
        .iter()
        .map(|c| {
            let of = |at: usize| spot(&children[at], row.down).cross;
            (of(c.title), c.body.map_or(0.0, of))
        })
        .collect();
    for (pieces, from, to) in moves {
        let cell = &row.cells[*from];
        let (old, new) = (
            row.start + row.pitch * *from as f64,
            row.start + share.pitch * *to as f64,
        );
        let names = cell.all();
        let title = spot(&children[cell.title], row.down);
        for (piece, was) in pieces.iter().zip(names) {
            let e = &mut children[*piece];
            let s = spot(e, row.down);
            let picture = cell.mark == Some(was) && row.kind == PartKind::Team;
            let fixed = cell.mark == Some(was) || matches!(e, Element::Group(_));
            let mut now = s;
            let off = s.main - old;
            if picture {
                now.len = s.len * change.picture;
                now.deep = s.deep * change.picture;
            } else if !fixed && s.len >= row.size * 0.8 {
                now.len = s.len * grows;
            } else if s.len > share.size {
                now.len = share.size;
            }
            // A disc stays round.
            let round = matches!(e, Element::Shape(x) if x.shape == "ellipse");
            if round && !picture && now.len < s.len {
                now.deep = s.deep * now.len / s.len;
                now.cross += (s.deep - now.deep) / 2.0;
            }
            let centred = off > 1.0 && (off + s.len / 2.0 - row.size / 2.0).abs() <= 2.0;
            now.main = new
                + match (row.down, centred) {
                    (true, _) => off,
                    (false, true) => (share.size - now.len) / 2.0,
                    (false, false) => off * grows,
                };
            if !row.down && !row.by_turns && !picture {
                let under = s.cross >= title.cross - 1.0 && row.kind == PartKind::Team;
                now.cross += if under { change.under } else { 0.0 };
                if was == cell.title {
                    now.deep += change.head;
                } else if s.cross > title.cross + 1.0 {
                    now.cross += change.head;
                }
                // The words under a heading end where they ended.
                if cell.body == Some(was) {
                    now.deep = (s.deep - (now.cross - s.cross)).max(12.0);
                }
            }
            if row.by_turns && from % 2 != to % 2 {
                let other = sides[if *from == 0 { 1 } else { from - 1 }];
                if was == cell.title {
                    now.cross = other.0;
                } else if cell.body == Some(was) {
                    now.cross = other.1;
                }
            }
            put(e, row.down, now);
        }
    }
    settle_axis(children, row, share, moves.len());
}

/// The line beside dates that stand under each other goes from the first dot to the last.
fn settle_axis(children: &mut [Element], row: &Row, share: Share, n: usize) {
    let (Some(at), true) = (row.axis, row.down) else {
        return;
    };
    let was = spot(&children[at], true);
    if (was.len - row.pitch * (row.cells.len() - 1) as f64).abs() < 3.0 {
        let len = share.pitch * (n - 1) as f64;
        put(&mut children[at], true, Spot { len, ..was });
    }
}
