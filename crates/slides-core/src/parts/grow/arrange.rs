//! Putting the pieces of a part where its new number of items stands, the figures of its steps counted
//! again, and a timeline turned when its dates no longer fit the way it stood.

use super::place::{self, Share, Spot, put, spot};
use super::shape::{self, Cell, Row};
use super::{Site, words};
use crate::model::{Element, GroupEl, Theme};
use crate::ops::geometry::translate;
use crate::parts::PartItem;
use crate::resolve::Rect;

/// Which item goes to which place, with its pieces.
pub(super) type Move = (Vec<usize>, usize, usize);

pub(super) fn arrange(
    theme: &Theme,
    group: &mut GroupEl,
    row: &Row,
    share: Share,
    turned: bool,
    moves: &[Move],
    site: Site,
) {
    number(group, row, moves);
    if turned {
        turn(theme, &mut group.children, row, moves, site.rect);
    } else {
        place::settle(theme, &mut group.children, row, share, moves);
    }
}

/// Counts the items again, from the figure the first had.
fn number(group: &mut GroupEl, row: &Row, moves: &[Move]) {
    let figure = |children: &[Element], at: usize| children[at].text().and_then(shape::number_of);
    let Some(first) = row.cells[0].count.and_then(|c| figure(&group.children, c)) else {
        return;
    };
    for (pieces, from, to) in moves {
        let Some(count) = row.cells[*from].count else {
            continue;
        };
        let Some(k) = row.cells[*from].all().iter().position(|i| *i == count) else {
            continue;
        };
        if let Some(text) = words::text_mut(&mut group.children[pieces[k]]) {
            words::renumber(text, first + *from as u32, first + *to as u32);
        }
    }
}

/// Puts a timeline the other way, where a new one with as many dates would have its pieces.
fn turn(theme: &Theme, children: &mut [Element], row: &Row, moves: &[Move], room: Rect) {
    let mut by_place: Vec<&Move> = moves.iter().collect();
    by_place.sort_by_key(|m| m.2);
    let piece = |m: &Move, slot: fn(&Cell) -> Option<usize>| {
        let cell = &row.cells[m.1];
        let at = slot(cell)?;
        Some(m.0[cell.all().iter().position(|i| *i == at)?])
    };
    let says = |at: Option<usize>| at.and_then(|i| children[i].text()).map(|t| t.plain_text());
    let entries: Vec<PartItem> = by_place
        .iter()
        .map(|m| PartItem {
            title: says(piece(m, |c| Some(c.title))).unwrap_or_default(),
            text: piece(m, |c| c.body).map(|_| "words".to_owned()),
        })
        .collect();
    let Element::Group(model) = crate::parts::part(theme, row.kind, &entries, room) else {
        return;
    };
    let boxes: Vec<(bool, Spot)> = model
        .children
        .iter()
        .map(|e| (matches!(e, Element::Shape(_)), spot(e, false)))
        .collect();
    let mut dots = boxes.iter().filter(|b| b.0);
    let mut texts = boxes[1..].iter().filter(|b| !b.0);
    if let (Some(axis), Some((_, line))) = (row.axis, boxes.first()) {
        put(&mut children[axis], false, *line);
    }
    for m in by_place {
        let title = piece(m, |c| Some(c.title));
        let was = title.map(|i| spot(&children[i], false));
        let slots = [(piece(m, |c| c.mark), dots.next()), (title, texts.next())];
        let body = piece(m, |c| c.body);
        let body = (body, body.and_then(|_| texts.next()));
        for (at, to) in slots.into_iter().chain([body]) {
            if let (Some(at), Some((_, to))) = (at, to) {
                put(&mut children[at], false, *to);
            }
        }
        // What somebody put beside a date goes with it.
        let (Some(was), Some(now)) = (was, title.map(|i| spot(&children[i], false))) else {
            continue;
        };
        let cell = &row.cells[m.1];
        for (at, from) in m.0.iter().zip(cell.all()) {
            if cell.rest.contains(&from) {
                translate(
                    &mut children[*at],
                    now.main - was.main,
                    now.cross - was.cross,
                );
            }
        }
    }
}
