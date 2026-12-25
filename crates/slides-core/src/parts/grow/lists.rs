//! The two parts whose items are not elements of their own: an agenda is one numbered list, and a
//! grid of cards keeps its cards itself.

use std::ops::Range;

use super::words;
use crate::composites::card_grid::auto_columns;
use crate::model::{CardGridEl, Element, ListKind, Paragraph, Text};
use crate::parts::PartKind;
use crate::resolve::Rect;

/// The most cards a grid grows to: more would be too small to read.
pub(super) const MOST_CARDS: usize = 12;

fn starts(p: &Paragraph) -> bool {
    p.list == Some(ListKind::Number) && p.level.unwrap_or(0) == 0
}

/// The paragraphs of each line of an agenda: the line and the points under it.
pub(super) fn lines(text: &Text) -> Vec<Range<usize>> {
    let all = &text.paragraphs;
    let under = |p: &Paragraph| p.list.is_some() && p.level.unwrap_or(0) > 0;
    (0..all.len())
        .filter(|i| starts(&all[*i]))
        .map(|i| i..i + 1 + all[i + 1..].iter().take_while(|p| under(p)).count())
        .collect()
}

/// The one numbered list of a group, by its place among the children.
pub(super) fn agenda(children: &[Element]) -> Option<usize> {
    let mut lists = (0..children.len())
        .filter(|i| matches!(&children[*i], Element::Text(t) if !lines(&t.text).is_empty()));
    let one = lists.next()?;
    lists.next().is_none().then_some(one)
}

pub(super) fn add_line(text: &mut Text, at: usize) {
    let lines = lines(text);
    let beside = &lines[at.max(1) - 1];
    let (from, to) = (
        beside.start,
        if at == 0 { beside.start } else { beside.end },
    );
    let mut made = Text::from_paragraphs(vec![text.paragraphs[from].clone()]);
    words::write(&mut made, &words::title(PartKind::Agenda, at + 1));
    if at == 0 {
        // The list goes on counting from where it did.
        made.paragraphs[0].start = text.paragraphs[from].start.take();
    }
    text.paragraphs.splice(to..to, made.paragraphs);
}

pub(super) fn remove_line(text: &mut Text, at: usize) {
    let gone = lines(text)[at].clone();
    let first = text.paragraphs[gone.start].start;
    text.paragraphs.drain(gone.clone());
    if let Some(next) = text.paragraphs.get_mut(gone.start)
        && starts(next)
        && next.start.is_none()
    {
        next.start = first;
    }
}

pub(super) fn add_card(grid: &mut CardGridEl, at: usize) {
    let beside = grid.cards.get(at.max(1) - 1);
    let made = crate::model::Card {
        title: format!("Card {}", grid.cards.len() + 1),
        body: beside
            .is_none_or(|c| c.body.is_some())
            .then(|| "A line about it".to_owned()),
        extra: crate::model::Extra::new(),
    };
    grid.cards.insert(at, made);
}

/// Where each card stands, near enough to put a button beside it.
pub(super) fn card_places(grid: &CardGridEl, room: Rect) -> Vec<Rect> {
    let n = grid.cards.len();
    let columns = match grid.columns {
        Some(c) if c > 0 => (c as usize).min(n),
        _ => auto_columns(n),
    }
    .max(1);
    let (w, h) = (
        room.w / columns as f64,
        room.h / n.div_ceil(columns).max(1) as f64,
    );
    (0..n)
        .map(|i| Rect {
            x: room.x + w * (i % columns) as f64,
            y: room.y + h * (i / columns) as f64,
            w,
            h,
        })
        .collect()
}
