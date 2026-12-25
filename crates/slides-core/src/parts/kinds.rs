//! Where each part puts its words. Columns share one gutter, headings share one line, and everything
//! begins at the top of its room; what is alone in it or says very little stands near its middle.

use super::draw::{Pen, Type, low};
use super::{PartItem, PartKind};
use crate::model::ListKind;

/// Space between columns.
const GUTTER: f64 = 36.0;
/// Space between a heading and the words under it.
const UNDER: f64 = 6.0;

pub(super) fn draw(pen: &mut Pen, kind: PartKind, items: &[PartItem]) {
    match kind {
        PartKind::Agenda => agenda(pen, items),
        PartKind::Timeline => timeline(pen, items),
        PartKind::Steps => steps(pen, items),
        PartKind::Comparison => comparison(pen, items),
        PartKind::TwoByTwo => two_by_two(pen, items),
        PartKind::Team => team(pen, items),
        PartKind::Quote => quote(pen, items),
        PartKind::KeyNumber => key_number(pen, items),
    }
    if matches!(
        kind,
        PartKind::Steps | PartKind::Comparison | PartKind::Timeline
    ) {
        pen.settle();
    }
}

fn said(item: &PartItem) -> &str {
    item.text.as_deref().unwrap_or_default().trim()
}

/// The left edge and the width of each of `n` columns.
fn columns(w: f64, n: usize, gutter: f64) -> Vec<(f64, f64)> {
    let n = n.max(1);
    let each = (w - gutter * (n - 1) as f64) / n as f64;
    (0..n).map(|i| (i as f64 * (each + gutter), each)).collect()
}

/// The room the headings of a row of entries take in columns `w` wide: a name too long for its column
/// takes a second line, and then the words under all of them start lower, on one line across the slide.
fn heads(pen: &Pen, items: &[PartItem], w: f64) -> f64 {
    let line = pen.line(Type::Label);
    let long = |item: &PartItem| item.title.chars().count() as f64 * line * 0.42 > w;
    if items.iter().any(long) {
        line * 2.0
    } else {
        line
    }
}

/// A heading `head` tall and the words under it, from `y` to `h` down.
fn entry(pen: &mut Pen, item: &PartItem, head: f64, (x, y, w, h): (f64, f64, f64, f64)) {
    pen.words(Type::Label, &item.title, (x, y, w, head));
    if !said(item).is_empty() {
        let top = y + head + UNDER;
        pen.words(Type::Small, said(item), (x, top, w, y + h - top));
    }
}

/// One numbered list: the easiest thing to add a line to.
fn agenda(pen: &mut Pen, items: &[PartItem]) {
    let names: Vec<&str> = items.iter().map(|i| i.title.trim()).collect();
    let (w, h) = (pen.w.min(640.0), pen.h);
    pen.list(
        Type::Agenda,
        &names.join("\n"),
        ListKind::Number,
        (0.0, 0.0, w, h),
    );
}

/// The least a date's words need to be read across the slide.
pub(super) const LEAST_DATE: f64 = 148.0;

/// A line across the room with a dot where each date begins, or down it when there are too many dates
/// to stand side by side.
fn timeline(pen: &mut Pen, items: &[PartItem]) {
    let (w, h) = (pen.w, pen.h);
    let (_, each) = columns(w, items.len(), GUTTER)[0];
    if each < LEAST_DATE {
        return timeline_down(pen, items);
    }
    let head = heads(pen, items, each);
    let dot = 10.0;
    let y = dot / 2.0 + (h * 0.12).round();
    pen.rule((0.0, y), (w, 0.0));
    for (item, (x, each)) in items.iter().zip(columns(w, items.len(), GUTTER)) {
        pen.dot(x + dot / 2.0, y, dot);
        entry(pen, item, head, (x, y + 22.0, each, h - y - 22.0));
    }
}

/// The dates in a column of their own, the line beside them, the words at its right.
fn timeline_down(pen: &mut Pen, items: &[PartItem]) {
    let (w, h) = (pen.w, pen.h);
    let line = pen.line(Type::Label);
    let longest = items.iter().map(|i| i.title.trim().chars().count()).max();
    let dates = (longest.unwrap_or(4) as f64 * line * 0.5 + 8.0).clamp(56.0, w * 0.3);
    let (at, words) = (dates + 16.0, dates + 40.0);
    let each = h / items.len().max(1) as f64;
    let (first, last) = (
        line / 2.0,
        each * (items.len().max(1) - 1) as f64 + line / 2.0,
    );
    pen.rule((at, first), (0.0, last - first));
    for (i, item) in items.iter().enumerate() {
        let y = each * i as f64;
        pen.words(Type::Label, &item.title, (0.0, y, dates, line));
        pen.dot(at, y + line / 2.0, 10.0);
        if !said(item).is_empty() {
            pen.words(Type::Small, said(item), (words, y, w - words, each));
        }
    }
}

/// Columns, each under a thin line with its place in the order.
fn steps(pen: &mut Pen, items: &[PartItem]) {
    let (w, h) = (pen.w, pen.h);
    let count = pen.line(Type::Count);
    let head = heads(pen, items, columns(w, items.len(), GUTTER)[0].1);
    for (i, (item, (x, each))) in items
        .iter()
        .zip(columns(w, items.len(), GUTTER))
        .enumerate()
    {
        pen.rule((x, 0.0), (each, 0.0));
        pen.words(Type::Count, &(i + 1).to_string(), (x, 14.0, each, count));
        let y = 14.0 + count + 10.0;
        entry(pen, item, head, (x, y, each, h - y));
    }
}

/// Columns of points, two or three, each under its name and a thin line.
fn comparison(pen: &mut Pen, items: &[PartItem]) {
    let (w, h) = (pen.w, pen.h);
    let line = pen.line(Type::Label);
    // One line each is no list, and stands without a point before it.
    let single = items.iter().all(|i| said(i).lines().count() < 2);
    for (item, (x, each)) in items.iter().zip(columns(w, items.len().max(2), 48.0)) {
        pen.words(Type::Label, &item.title, (x, 0.0, each, line));
        pen.rule((x, line + 8.0), (each, 0.0));
        if !said(item).is_empty() {
            let y = line + 22.0;
            let place = (x, y, each, h - y);
            if single {
                pen.words(Type::Body, said(item), place);
            } else {
                pen.list(Type::Body, said(item), ListKind::Bullet, place);
            }
        }
    }
}

/// Four fields around a cross of thin lines.
fn two_by_two(pen: &mut Pen, items: &[PartItem]) {
    let (w, h) = (pen.w, pen.h);
    let gap = 28.0;
    pen.rule((0.0, h / 2.0), (w, 0.0));
    pen.rule((w / 2.0, 0.0), (0.0, h));
    let (each_w, each_h) = (w / 2.0 - gap, h / 2.0 - gap);
    let head = heads(pen, items, each_w);
    for (i, item) in items.iter().enumerate() {
        let x = if i % 2 == 0 { 0.0 } else { w / 2.0 + gap };
        let y = if i < 2 { 0.0 } else { h / 2.0 + gap - 8.0 };
        entry(pen, item, head, (x, y, each_w, each_h));
    }
}

/// A picture for each person, the name and the role under it.
fn team(pen: &mut Pen, items: &[PartItem]) {
    let (w, h) = (pen.w, pen.h);
    let under = pen.line(Type::Label) + UNDER + pen.line(Type::Small) * 2.0;
    let n = items.len().max(3);
    let cells = columns(w, n, GUTTER);
    let head = heads(pen, items, cells[0].1);
    let side = (h - under - 14.0).min(cells[0].1).clamp(24.0, 220.0);
    for (item, (x, each)) in items.iter().zip(cells) {
        pen.picture(&format!("Picture of {}", item.title), (x, 0.0, side, side));
        entry(pen, item, head, (x, side + 14.0, each, h - side - 14.0));
    }
}

fn quote(pen: &mut Pen, items: &[PartItem]) {
    let Some(item) = items.first() else { return };
    let w = pen.w.min(720.0);
    let source = pen.line(Type::Source);
    // The words take the lines they need, so that the source stands close under them.
    let line = pen.line(Type::Quote);
    let per_line = (w / (line * 0.37)).max(1.0);
    let lines = (item.title.chars().count() as f64 / per_line)
        .ceil()
        .max(1.0);
    let h = (line * lines).min(pen.h - source - 20.0).max(line);
    let (under, y) = if said(item).is_empty() {
        (0.0, low(pen.h - h))
    } else {
        (source + 16.0, low(pen.h - h - source - 16.0))
    };
    pen.words(Type::Quote, &item.title, (0.0, y, w, h));
    if under > 0.0 {
        pen.words(Type::Source, said(item), (0.0, y + h + 16.0, w, source));
    }
}

fn key_number(pen: &mut Pen, items: &[PartItem]) {
    let Some(item) = items.first() else { return };
    let (w, h) = (pen.w, pen.h);
    let lead = pen.line(Type::Lead) * 2.0;
    let number = pen.line(Type::Number).min(h - lead - 8.0).max(24.0);
    let y = low(h - number - 8.0 - lead);
    pen.words(Type::Number, &item.title, (0.0, y, w, number));
    if !said(item).is_empty() {
        pen.words(
            Type::Lead,
            said(item),
            (0.0, y + number + 8.0, w.min(640.0), h - y - number - 8.0),
        );
    }
}
