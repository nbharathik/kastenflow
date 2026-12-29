//! One more item in a part, or one fewer: the others share its room again. It works on the part as it
//! is now, so every word, look, link and picture a person gave it stays, and so does what they added.

mod arrange;
mod lists;
mod place;
mod shape;
mod words;

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use ts_rs::TS;

use super::PartKind;
use crate::model::{Deck, Element, GroupEl, Theme};
use crate::ops::geometry::union;
use crate::resolve::{Rect, box_in};
use arrange::{Move, arrange};
use place::{Share, spot};
use shape::{Cell, Row};

model! {
    /// An item of a part, as the editor points at it.
    #[serde(rename_all = "camelCase")]
    pub struct PartPlace {
        /// The elements it is made of. The lines of an agenda share one, and so do cards.
        pub ids: Vec<String>,
        /// The element that holds its name.
        pub title: String,
        /// The paragraph its name is, in an agenda that is one list.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        pub paragraph: Option<u32>,
        pub x: f64,
        pub y: f64,
        pub w: f64,
        pub h: f64,
    }

    /// Where the next item of a part would begin, in slide units.
    #[serde(rename_all = "camelCase")]
    pub struct PartEnd {
        pub x: f64,
        pub y: f64,
        /// Whether the items follow each other down the slide.
        pub down: bool,
    }

    /// The items of a part that can have one more or one fewer.
    #[serde(rename_all = "camelCase")]
    pub struct PartItems {
        pub items: Vec<PartPlace>,
        /// The end of the part. Absent when it holds as many as can be read.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        pub end: Option<PartEnd>,
        pub can_remove: bool,
    }
}

const NOT_A_PART: &str = "These items no longer stand evenly, so there is no place for one more or one fewer. Align them first.";

/// Where the part stands: the box it has on its slide, and the slide's right edge.
#[derive(Clone, Copy)]
pub struct Site {
    pub rect: Rect,
    pub right: f64,
}

/// The new item: its place among the items, its elements, and the one with its name.
#[derive(Clone, Debug, PartialEq)]
pub struct Made {
    pub item: usize,
    pub title: usize,
}

fn full(what: &str, most: usize) -> String {
    format!("A {what} holds at most {most} items. Put the rest on another slide.")
}

const NO_ROOM: &str = "There is no room for one more item. Make the part larger first.";
const LAST_TWO: &str = "Two items are the fewest a part has. Delete the whole part instead.";

fn box_of(e: &Element) -> Option<Rect> {
    e.base().rect().map(|(x, y, w, h)| Rect { x, y, w, h })
}

/// How the part would be shared by `n` items, and whether a timeline turns then. None when they would
/// be too small to read.
fn plan(theme: &Theme, group: &GroupEl, row: &Row, n: usize, site: Site) -> Option<(Share, bool)> {
    let share = place::share(row, n, site.right);
    let turns = place::turns(theme, &group.children, row, share, site.rect, n);
    (turns || n < row.cells.len() || place::fits(theme, &group.children, row, share))
        .then_some((share, turns))
}

/// The items of an element of a slide, with the box it has there.
pub fn items_on(deck: &Deck, slide: &str, id: &str) -> Option<PartItems> {
    let slide = deck.slide(slide)?;
    let element = slide.element(id)?;
    let rect = box_in(&deck.theme, &slide.layout, element)?;
    let right = deck.size.w;
    items(&deck.theme, element, Site { rect, right })
}

/// The items of a part, or None for an element that is none or whose items do not stand evenly.
pub fn items(theme: &Theme, element: &Element, site: Site) -> Option<PartItems> {
    let place = |ids: Vec<String>, title: &str, paragraph: Option<usize>, r: Rect| PartPlace {
        ids,
        title: title.to_owned(),
        paragraph: paragraph.map(|p| p as u32),
        x: r.x,
        y: r.y,
        w: r.w,
        h: r.h,
    };
    match element {
        Element::CardGrid(grid) if !grid.cards.is_empty() => {
            let places = lists::card_places(grid, site.rect);
            let last = *places.last()?;
            let id = element.id();
            Some(PartItems {
                can_remove: places.len() > 1,
                end: (places.len() < lists::MOST_CARDS).then_some(PartEnd {
                    x: last.x + last.w,
                    y: last.y + last.h / 2.0,
                    down: false,
                }),
                items: places
                    .into_iter()
                    .map(|r| place(vec![id.to_owned()], id, None, r))
                    .collect(),
            })
        }
        Element::Group(group) => {
            let children = &group.children;
            let Some(row) = shape::read(children) else {
                return agenda_items(theme, children, place);
            };
            let n = row.cells.len();
            let of_cell = |cell: &Cell| {
                let all = cell.all();
                let r = union(all.iter().filter_map(|i| box_of(&children[*i])))?;
                let ids = all.iter().map(|i| children[*i].id().to_owned()).collect();
                Some(place(ids, children[cell.title].id(), None, r))
            };
            let room = n < row.kind.most() && plan(theme, group, &row, n + 1, site).is_some();
            Some(PartItems {
                items: row.cells.iter().map(of_cell).collect::<Option<_>>()?,
                end: room.then(|| end_of(children, &row)),
                can_remove: n > 2,
            })
        }
        _ => None,
    }
}

fn agenda_items(
    theme: &Theme,
    children: &[Element],
    place: impl Fn(Vec<String>, &str, Option<usize>, Rect) -> PartPlace,
) -> Option<PartItems> {
    let list = &children[lists::agenda(children)?];
    let text = list.text()?;
    let r = box_of(list)?;
    let lines = lists::lines(text);
    let high = crate::lint::estimate::text_size(theme, "body", text, r.w).height;
    Some(PartItems {
        items: lines
            .iter()
            .map(|l| place(vec![list.id().to_owned()], list.id(), Some(l.start), r))
            .collect(),
        end: (lines.len() < PartKind::Agenda.most()).then_some(PartEnd {
            x: r.x + 12.0,
            y: r.y + high.min(r.h),
            down: true,
        }),
        can_remove: lines.len() > 2,
    })
}

/// The end of the row, level with what every item begins with.
fn end_of(children: &[Element], row: &Row) -> PartEnd {
    let last = &row.cells[row.cells.len() - 1];
    let head = last.count.or(last.mark).unwrap_or(last.title);
    let s = spot(&children[head], row.down);
    let main = row.start + row.pitch * (row.cells.len() - 1) as f64 + row.size;
    let cross = s.cross + s.deep / 2.0;
    let (x, y) = if row.down {
        (cross, main)
    } else {
        (main, cross)
    };
    PartEnd {
        x,
        y,
        down: row.down,
    }
}

/// Adds an item at `at`, or at the end. The new elements have no ids yet. Answers with where the
/// element that holds its name is: an index into the group's children, or 0 for a grid of cards.
pub fn add(
    theme: &Theme,
    element: &mut Element,
    at: Option<usize>,
    site: Site,
) -> Result<Made, String> {
    match element {
        Element::CardGrid(grid) => {
            let n = grid.cards.len();
            if n >= lists::MOST_CARDS {
                return Err(full("card grid", lists::MOST_CARDS));
            }
            let item = at.unwrap_or(n).min(n);
            lists::add_card(grid, item);
            Ok(Made { item, title: 0 })
        }
        Element::Group(group) => {
            if let Some(row) = shape::read(&group.children) {
                return add_to(theme, group, &row, at, site);
            }
            let title = lists::agenda(&group.children).ok_or(NOT_A_PART)?;
            let text = words::text_mut(&mut group.children[title]).ok_or(NOT_A_PART)?;
            let n = lists::lines(text).len();
            if n >= PartKind::Agenda.most() {
                return Err(full("agenda", PartKind::Agenda.most()));
            }
            let item = at.unwrap_or(n).min(n);
            lists::add_line(text, item);
            Ok(Made { item, title })
        }
        _ => Err(NOT_A_PART.to_owned()),
    }
}

/// Takes the item at `at` away, or the last one. Answers with its place.
pub fn remove(
    theme: &Theme,
    element: &mut Element,
    at: Option<usize>,
    site: Site,
) -> Result<usize, String> {
    let place = |n: usize, least: usize| match at.unwrap_or(n - 1) {
        _ if n <= least && least > 1 => Err(LAST_TWO.to_owned()),
        _ if n <= least => Err("This is the only card. Delete the whole grid instead.".to_owned()),
        item if item < n => Ok(item),
        item => Err(format!("There is no item {item}; it has {n}, from 0.")),
    };
    match element {
        Element::CardGrid(grid) if !grid.cards.is_empty() => {
            let item = place(grid.cards.len(), 1)?;
            grid.cards.remove(item);
            Ok(item)
        }
        Element::Group(group) => {
            if let Some(row) = shape::read(&group.children) {
                let item = place(row.cells.len(), 2)?;
                remove_from(theme, group, &row, item, site);
                return Ok(item);
            }
            let list = lists::agenda(&group.children).ok_or(NOT_A_PART)?;
            let text = words::text_mut(&mut group.children[list]).ok_or(NOT_A_PART)?;
            let item = place(lists::lines(text).len(), 2)?;
            lists::remove_line(text, item);
            Ok(item)
        }
        _ => Err(NOT_A_PART.to_owned()),
    }
}

fn add_to(
    theme: &Theme,
    group: &mut GroupEl,
    row: &Row,
    at: Option<usize>,
    site: Site,
) -> Result<Made, String> {
    let n = row.cells.len();
    if n >= row.kind.most() {
        let what = row.kind.label().to_lowercase();
        return Err(full(&what, row.kind.most()));
    }
    let (share, turned) = plan(theme, group, row, n + 1, site).ok_or(NO_ROOM)?;
    let item = at.unwrap_or(n).min(n);
    // The item before it, or for dates above and below a line the last one on the side it goes to.
    let beside = match item {
        0 => 0,
        i if row.by_turns => i.saturating_sub(2),
        i => i - 1,
    };
    let cell = &row.cells[beside];
    let old = group.children.len();
    let copied = cell.all();
    let mut title = 0;
    for from in &copied {
        let mut made = words::like(&group.children[*from], row.kind);
        if let Some(text) = words::text_mut(&mut made) {
            if cell.title == *from {
                title = group.children.len();
                words::write(text, &words::title(row.kind, item + 1));
            } else if cell.count != Some(*from) {
                // The figure is counted below, with the others.
                words::write(text, &words::said(row.kind));
            }
        }
        group.children.push(made);
    }
    let mut moves: Vec<Move> = row
        .cells
        .iter()
        .enumerate()
        .map(|(i, c)| (c.all(), i, if i < item { i } else { i + 1 }))
        .collect();
    moves.push(((old..old + copied.len()).collect(), beside, item));
    arrange(theme, group, row, share, turned, &moves, site);

    // The new item lies in the pile where the one beside it does.
    let made = group.children.split_off(old);
    let after = copied.last().map_or(old, |i| i + 1);
    group.children.splice(after..after, made);
    Ok(Made {
        item,
        title: after + title - old,
    })
}

fn remove_from(theme: &Theme, group: &mut GroupEl, row: &Row, item: usize, site: Site) {
    let n = row.cells.len() - 1;
    let share = place::share(row, n, site.right);
    let turned = place::turns(theme, &group.children, row, share, site.rect, n);
    let kept = row.cells.iter().enumerate().filter(|(i, _)| *i != item);
    let moves: Vec<Move> = kept
        .map(|(i, c)| (c.all(), i, if i < item { i } else { i - 1 }))
        .collect();
    arrange(theme, group, row, share, turned, &moves, site);
    let gone = row.cells[item].all();
    let mut at = 0;
    group.children.retain(|_| {
        at += 1;
        !gone.contains(&(at - 1))
    });
}
