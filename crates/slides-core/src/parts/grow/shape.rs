//! Finding the items of a part from where its pieces stand. A part is a group of ordinary elements and
//! its name may have been changed, so nothing but the picture it makes says what it is: words that
//! stand evenly, with a dot, a number, a picture or a list beside each of them.

use crate::model::{Element, ListKind, Text};
use crate::parts::PartKind;
use crate::resolve::Rect;

/// How far something may be from its place and still stand evenly, in slide units.
const EVEN: f64 = 2.0;
/// The same for the pieces of an item, which older parts put down in whole units.
const NEAR: f64 = 3.0;

/// One item: the places of its pieces among the group's children.
#[derive(Clone, Debug, Default)]
pub(super) struct Cell {
    /// The figure of a step.
    pub count: Option<usize>,
    /// The dot of a date, or the picture of a person.
    pub mark: Option<usize>,
    pub title: usize,
    pub body: Option<usize>,
    /// The thin line of its own, and whatever else stands in its place.
    pub rest: Vec<usize>,
}

impl Cell {
    pub fn all(&self) -> Vec<usize> {
        let named = [self.count, self.mark, Some(self.title), self.body];
        let mut all: Vec<usize> = named.into_iter().flatten().collect();
        all.extend(&self.rest);
        all.sort_unstable();
        all
    }
}

/// The items of a part and how they share its room.
#[derive(Clone, Debug)]
pub(super) struct Row {
    pub kind: PartKind,
    /// Whether the items stand under each other rather than side by side.
    pub down: bool,
    /// Whether the dates stand above and below their line by turns.
    pub by_turns: bool,
    pub cells: Vec<Cell>,
    /// The line of a timeline.
    pub axis: Option<usize>,
    /// Where the first item begins, how far it is to the next, and how much of that is its own.
    pub start: f64,
    pub pitch: f64,
    pub size: f64,
}

#[derive(Clone, Copy, PartialEq)]
enum Class {
    Words,
    Dot,
    Picture,
    Line,
    Other,
}

/// A piece of the group, measured along the way its items follow each other and across it.
#[derive(Clone, Copy)]
struct Bit {
    at: usize,
    class: Class,
    main: f64,
    len: f64,
    cross: f64,
    deep: f64,
}

/// The box of an element, unless it is turned: what is turned stands in no row.
fn upright(e: &Element) -> Option<Rect> {
    let (x, y, w, h) = e.base().rect()?;
    let r = Rect { x, y, w, h };
    (e.base().rotation.unwrap_or(0.0).rem_euclid(360.0) == 0.0).then_some(r)
}

fn class_of(e: &Element) -> Class {
    match e {
        Element::Text(_) => Class::Words,
        Element::Shape(s) if s.text.as_ref().is_some_and(|t| !t.is_blank()) => Class::Words,
        Element::Shape(s) if s.shape == "ellipse" => Class::Dot,
        Element::Image(_) => Class::Picture,
        Element::Line(_) => Class::Line,
        _ => Class::Other,
    }
}

fn bits(children: &[Element], down: bool) -> Vec<Bit> {
    let bit = |(at, e): (usize, &Element)| {
        let r = upright(e)?;
        let (main, len, cross, deep) = if down {
            (r.y, r.h, r.x, r.w)
        } else {
            (r.x, r.w, r.y, r.h)
        };
        Some(Bit {
            at,
            class: class_of(e),
            main,
            len,
            cross,
            deep,
        })
    };
    children.iter().enumerate().filter_map(bit).collect()
}

/// The bits of a class that stand in one line, nearest line first, each in order.
fn rows(bits: &[Bit], class: Class) -> Vec<Vec<Bit>> {
    let mut of: Vec<Bit> = bits.iter().copied().filter(|b| b.class == class).collect();
    of.sort_by(|a, b| a.cross.total_cmp(&b.cross));
    let mut rows: Vec<Vec<Bit>> = Vec::new();
    for bit in of {
        match rows.last_mut() {
            Some(row) if bit.cross - row[0].cross <= EVEN => row.push(bit),
            _ => rows.push(vec![bit]),
        }
    }
    for row in &mut rows {
        row.sort_by(|a, b| a.main.total_cmp(&b.main));
    }
    rows
}

/// How far each of a row is from the next, when they stand evenly.
fn pitch_of(row: &[Bit]) -> Option<f64> {
    let (first, last) = (row.first()?, row.last()?);
    if row.len() < 2 {
        return None;
    }
    let pitch = (last.main - first.main) / (row.len() - 1) as f64;
    let even = row
        .iter()
        .enumerate()
        .all(|(i, b)| (b.main - first.main - pitch * i as f64).abs() <= EVEN);
    (pitch > 12.0 && even).then_some(pitch)
}

fn text_at(children: &[Element], at: usize) -> Option<&Text> {
    children.get(at)?.text()
}

/// The number some words are, when they are nothing else.
pub(super) fn number_of(text: &Text) -> Option<u32> {
    text.plain_text().trim().parse().ok()
}

fn is_bulleted(children: &[Element], at: usize) -> bool {
    text_at(children, at).is_some_and(|t| {
        !t.paragraphs.is_empty()
            && t.paragraphs
                .iter()
                .all(|p| p.list == Some(ListKind::Bullet))
    })
}

fn find(bits: &[Bit], at: Option<usize>) -> Option<Bit> {
    bits.iter().find(|b| Some(b.at) == at).copied()
}

/// Whether every item has the piece `slot` names, at the same place in it.
fn even(cells: &[Cell], own: &[Vec<Bit>], grid: &[Bit], slot: fn(&Cell) -> Option<usize>) -> bool {
    let places: Option<Vec<(f64, f64)>> = cells
        .iter()
        .zip(own)
        .zip(grid)
        .map(|((cell, bits), g)| find(bits, slot(cell)).map(|b| (b.main - g.main, b.cross)))
        .collect();
    let near = |a: f64, b: f64| (a - b).abs() <= NEAR;
    places.is_some_and(|all| {
        all.iter()
            .all(|p| near(p.0, all[0].0) && near(p.1, all[0].1))
    })
}

/// The part whose items stand where `grid` does: a row of words, or the dots of a line that has its
/// words above and below it by turns.
fn part_on(children: &[Element], bits: &[Bit], grid: &[Bit], down: bool) -> Option<Row> {
    let pitch = pitch_of(grid)?;
    let (n, first) = (grid.len(), grid[0]);
    let dots = first.class == Class::Dot;
    let mut own: Vec<Vec<Bit>> = grid.iter().map(|b| vec![*b]).collect();
    for b in bits.iter().filter(|b| grid.iter().all(|g| g.at != b.at)) {
        let k = if dots {
            ((b.main + b.len / 2.0 - first.main - first.len / 2.0) / pitch).round()
        } else {
            ((b.main - first.main + NEAR) / pitch).floor()
        };
        let fits = if dots {
            b.len <= pitch + NEAR
        } else {
            b.main + b.len <= first.main + (k + 1.0) * pitch + NEAR
        };
        if k >= 0.0 && k < n as f64 && fits {
            own[k as usize].push(*b);
        }
    }
    let mut cells = Vec::new();
    for (bits, g) in own.iter_mut().zip(grid) {
        bits.sort_by(|a, b| a.cross.total_cmp(&b.cross));
        cells.push(cell_of(children, bits, g, dots)?);
    }

    let axis = bits.iter().find(|b| {
        b.class == Class::Line && b.deep <= EVEN && b.len >= pitch * (n - 1) as f64 - NEAR
    });
    let marked = |class: Class| {
        cells
            .iter()
            .zip(&own)
            .all(|(c, bits)| find(bits, c.mark).is_some_and(|b| b.class == class))
    };
    let even = |slot: fn(&Cell) -> Option<usize>| even(&cells, &own, grid, slot);
    // With a heading of its own over every one of these words, they are not the headings: those are
    // there, and out of line.
    let headed = own.iter().zip(grid).zip(&cells).all(|((bits, g), c)| {
        bits.iter()
            .any(|b| b.class == Class::Words && b.cross < g.cross - EVEN && Some(b.at) != c.count)
    });
    // Each item has a dot or a picture and none is left over, or these are only every second one.
    let level = find(&own[0], cells[0].mark).map_or(first.cross, |b| b.cross);
    let level_with = |b: &&Bit| {
        matches!(b.class, Class::Dot | Class::Picture) && (b.cross - level).abs() <= NEAR
    };
    let one_each = even(|c| c.mark) && bits.iter().filter(level_with).count() == n;
    let kind = if headed && !dots {
        return None;
    } else if axis.is_some() && one_each && marked(Class::Dot) {
        PartKind::Timeline
    } else if dots {
        return None;
    } else if are_counted(children, &cells) && even(|c| c.count) {
        if down {
            PartKind::Agenda
        } else {
            PartKind::Steps
        }
    } else if !down && one_each {
        let over = own.iter().zip(grid).zip(&cells).all(|((bits, g), c)| {
            find(bits, c.mark).is_some_and(|m| m.cross + m.deep <= g.cross + NEAR)
        });
        over.then_some(PartKind::Team)?
    } else if !down && are_compared(children, &own, grid, &cells) {
        PartKind::Comparison
    } else {
        return None;
    };
    // Words moved out of line in one item: it no longer stands as the others do.
    if cells.iter().any(|c| c.body.is_some()) {
        let bodies: Vec<f64> = cells
            .iter()
            .zip(&own)
            .zip(grid)
            .filter_map(|((c, bits), g)| Some(find(bits, c.body)?.main - g.main))
            .collect();
        if bodies.iter().any(|b| (b - bodies[0]).abs() > NEAR) {
            return None;
        }
    }
    if dots && !by_turns(&own, grid, &cells) {
        return None;
    }

    // An item begins where the first of its own pieces does, and is as large as the largest.
    let named = |c: &Cell, bits: &[Bit]| -> Vec<Bit> {
        bits.iter()
            .copied()
            .filter(|b| !c.rest.contains(&b.at) || b.class == Class::Line)
            .collect()
    };
    let before = named(&cells[0], &own[0])
        .iter()
        .map(|b| b.main - first.main)
        .fold(0.0, f64::min);
    let largest = cells
        .iter()
        .zip(&own)
        .flat_map(|(c, bits)| named(c, bits))
        .map(|b| b.len)
        .fold(0.0, f64::max);
    Some(Row {
        kind,
        down,
        by_turns: dots,
        cells,
        axis: axis.filter(|_| kind == PartKind::Timeline).map(|b| b.at),
        start: first.main + before,
        pitch,
        size: if down { pitch } else { largest.min(pitch) },
    })
}

/// What each piece of an item is. Its bits come in the order they stand across.
fn cell_of(children: &[Element], bits: &[Bit], grid: &Bit, dots: bool) -> Option<Cell> {
    let words: Vec<&Bit> = bits.iter().filter(|b| b.class == Class::Words).collect();
    let title = if dots { words.first()?.at } else { grid.at };
    let at = words.iter().position(|b| b.at == title)?;
    let count = words[..at]
        .iter()
        .rev()
        .find(|b| text_at(children, b.at).and_then(number_of).is_some())
        .map(|b| b.at);
    let mark = bits
        .iter()
        .find(|b| b.class == Class::Picture)
        .or_else(|| bits.iter().find(|b| b.class == Class::Dot))
        .map(|b| b.at);
    let mut cell = Cell {
        count,
        mark,
        title,
        body: words.get(at + 1).map(|b| b.at),
        rest: Vec::new(),
    };
    let named = cell.all();
    cell.rest = bits
        .iter()
        .map(|b| b.at)
        .filter(|at| !named.contains(at))
        .collect();
    Some(cell)
}

/// Whether every item has a figure, each one more than the one before.
fn are_counted(children: &[Element], cells: &[Cell]) -> bool {
    let figures: Option<Vec<u32>> = cells
        .iter()
        .map(|c| number_of(text_at(children, c.count?)?))
        .collect();
    figures.is_some_and(|all| all.windows(2).all(|two| two[1] == two[0].saturating_add(1)))
}

/// Headings over lists of points, or over words with a thin line between.
fn are_compared(children: &[Element], own: &[Vec<Bit>], grid: &[Bit], cells: &[Cell]) -> bool {
    let words = |bits: &[Bit]| bits.iter().filter(|b| b.class == Class::Words).count();
    let listed = cells
        .iter()
        .all(|c| c.body.is_some_and(|at| is_bulleted(children, at)));
    let ruled = own.iter().zip(grid).all(|(bits, g)| {
        bits.iter()
            .any(|b| b.class == Class::Line && b.deep <= EVEN && b.cross > g.cross)
    });
    own.iter().all(|bits| words(bits) <= 2) && (listed || ruled)
}

/// Whether the words stand above and below the dots by turns, always at the same two heights.
fn by_turns(own: &[Vec<Bit>], grid: &[Bit], cells: &[Cell]) -> bool {
    let at: Option<Vec<f64>> = own
        .iter()
        .zip(grid)
        .zip(cells)
        .map(|((bits, g), c)| Some(find(bits, Some(c.title))?.cross - g.cross))
        .collect();
    at.is_some_and(|at| {
        at.windows(2).all(|two| (two[0] < 0.0) != (two[1] < 0.0))
            && at
                .windows(3)
                .all(|three| (three[0] - three[2]).abs() <= NEAR)
    })
}

/// The items of the part these elements make, or nothing when they make none, or no longer evenly.
pub(super) fn read(children: &[Element]) -> Option<Row> {
    [false, true].into_iter().find_map(|down| {
        let bits = bits(children, down);
        let words = rows(&bits, Class::Words);
        let dots = rows(&bits, Class::Dot);
        let found = words
            .iter()
            .find_map(|grid| part_on(children, &bits, grid, down));
        found.or_else(|| {
            dots.iter()
                .filter(|_| !down)
                .find_map(|grid| part_on(children, &bits, grid, down))
        })
    })
}
