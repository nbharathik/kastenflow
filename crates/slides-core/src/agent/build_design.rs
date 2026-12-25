//! What a slide of a spec shows besides words: a ready-made design with its entries, a table or a chart. An agent says
//! what is on the slide and never where it stands: the design's own layout, or the room under the title, gives it its
//! place. What is made is ordinary shapes, groups, tables and charts. A slide that names no layout gets one here too,
//! by the rules an outline follows.

use serde_json::{Map, Value, json};

use super::ToolError;
use super::build_spec::Wanted;
use super::settle::{Block, Little, blocks_of, fill, layout_for};
use crate::arrange::{figure_title, repeats};
use crate::markdown;
use crate::model::{
    Base, ChartEl, Deck, Element, Extra, Paragraph, TableCell, TableEl, TableRow, Text, Theme,
    empty_cell,
};
use crate::ops::chart_data::ChartInput;
use crate::outline;
use crate::parts::{self, PartItem, PartKind};
use crate::table_fit;

/// The most rows and columns a table is read with from the back of a room.
const MOST_ROWS: usize = 12;
const MOST_COLUMNS: usize = 8;
/// The tallest a row is drawn: a table of three rows is not stretched over the slide.
const TALLEST_ROW: f64 = 58.0;

/// The thing a slide is about, when it is not its words.
pub(super) enum Shown {
    Part(PartKind, Vec<PartItem>),
    Table(Vec<Vec<String>>),
    Chart(Box<ChartInput>),
    /// A few points, drawn in place of a list.
    Points(Box<Element>),
}

/// The names of the designs, for a message and for the tool's own words.
pub(super) fn design_names() -> String {
    PartKind::ALL
        .iter()
        .filter_map(|kind| serde_json::to_value(kind).ok())
        .filter_map(|name| name.as_str().map(str::to_owned))
        .collect::<Vec<_>>()
        .join(", ")
}

/// One entry: `{title, text}`, or only its name.
fn item_of(value: &Value) -> Option<PartItem> {
    match value {
        Value::String(name) if !name.trim().is_empty() => Some(PartItem::new(name.trim(), None)),
        Value::Object(_) => serde_json::from_value::<PartItem>(value.clone())
            .ok()
            .filter(|item| !item.title.trim().is_empty()),
        _ => None,
    }
}

fn part_of(object: &Map<String, Value>, name: &Value, at: &str) -> Result<Shown, String> {
    let kind = name.as_str().and_then(PartKind::named).ok_or_else(|| {
        format!(
            "`{at}.design` is one of: {}. For a table or a chart give `table` or `chart`",
            design_names()
        )
    })?;
    let items: Option<Vec<PartItem>> = object
        .get("items")
        .and_then(Value::as_array)
        .filter(|list| !list.is_empty())
        .and_then(|list| list.iter().map(item_of).collect());
    let items = items.ok_or_else(|| {
        format!("`{at}.items` must be a list of {{title, text?}}: the entries of the design")
    })?;
    // More would be too small to read, and leaving some out without a word would lose them.
    if items.len() > kind.most() {
        return Err(format!(
            "`{at}.items` has {} entries; {} takes at most {}. Make two slides of it, or say less",
            items.len(),
            kind.label().to_lowercase(),
            kind.most()
        ));
    }
    Ok(Shown::Part(kind, items))
}

fn table_of(value: &Value, at: &str) -> Result<Shown, String> {
    let cell = |v: &Value| match v {
        Value::String(s) => Some(s.trim().to_owned()),
        Value::Number(n) => Some(n.to_string()),
        Value::Null => Some(String::new()),
        _ => None,
    };
    let rows: Option<Vec<Vec<String>>> =
        value
            .as_array()
            .filter(|rows| !rows.is_empty())
            .and_then(|rows| {
                rows.iter()
                    .map(|row| {
                        let row = row.as_array().filter(|row| !row.is_empty())?;
                        row.iter().map(cell).collect()
                    })
                    .collect()
            });
    let rows = rows.ok_or_else(|| {
        format!(
            "`{at}.table` must be a list of rows, each a list of cells; the first is the header"
        )
    })?;
    let columns = rows.iter().map(Vec::len).max().unwrap_or(1);
    if rows.len() > MOST_ROWS || columns > MOST_COLUMNS {
        return Err(format!(
            "`{at}.table` has {} rows and {columns} columns; a slide shows at most {MOST_ROWS} and {MOST_COLUMNS}. Keep the rows that make the point",
            rows.len()
        ));
    }
    Ok(Shown::Table(rows))
}

/// What the slide shows, adding what is wrong with it to `errors`.
pub(super) fn read_shown(
    object: &Map<String, Value>,
    at: &str,
    errors: &mut Vec<String>,
) -> Option<Shown> {
    let given = |key: &str| object.get(key).filter(|v| !v.is_null());
    let found = match (given("design"), given("table"), given("chart")) {
        (None, None, None) => {
            if given("items").is_some() {
                errors.push(format!(
                    "`{at}.items` are the entries of a `design`: {}",
                    design_names()
                ));
            }
            return None;
        }
        (Some(name), None, None) => part_of(object, name, at),
        (None, Some(rows), None) => table_of(rows, at),
        (None, None, Some(chart)) => ChartInput::read(chart)
            .map(|input| Shown::Chart(Box::new(input)))
            .map_err(|e| format!("`{at}.chart`: {e}")),
        _ => Err(format!(
            "`{at}` has more than one of design, table and chart; a slide shows one thing"
        )),
    };
    found.map_err(|why| errors.push(why)).ok()
}

/// A slide with a title, or the words of a slot, by role.
fn slot<'a>(wanted: &'a Wanted, role: &str) -> &'a str {
    wanted.content.get(role).map_or("", |words| words.trim())
}

/// The layout for what the slide shows. A quotation or a figure without a title has a slide of its own, in slots.
fn layout_of(theme: &Theme, wanted: &mut Wanted) -> Option<&'static str> {
    let shown = wanted.shown.take()?;
    let (layout, back) = match shown {
        Shown::Table(rows) => ("table", Some(Shown::Table(rows))),
        Shown::Chart(input) => ("chart", Some(Shown::Chart(input))),
        Shown::Part(kind @ (PartKind::Quote | PartKind::KeyNumber), items)
            if slot(wanted, "title").is_empty()
                && wanted.content.keys().all(|role| role == "title") =>
        {
            let (layout, name, text) = if kind == PartKind::Quote {
                ("quote", "quote", "caption")
            } else {
                ("big-number", "number", "label")
            };
            if theme.layout(layout).is_none() {
                ("title-only", Some(Shown::Part(kind, items)))
            } else {
                wanted.content.clear();
                for item in items {
                    let words = |s: &str| markdown::escape_inline(s.trim(), false);
                    wanted.content.insert(name.to_owned(), words(&item.title));
                    if let Some(said) = item.text.filter(|t| !t.trim().is_empty()) {
                        wanted.content.insert(text.to_owned(), words(&said));
                    }
                }
                (layout, None)
            }
        }
        other => ("title-only", Some(other)),
    };
    wanted.shown = back;
    Some(if theme.layout(layout).is_some() {
        layout
    } else {
        "title-only"
    })
}

/// The blocks of a slide's body, as an outline cuts them; none when it holds something an outline reads otherwise.
fn cut(body: &str) -> Option<Vec<Vec<Paragraph>>> {
    let read = outline::parse_outline(&format!("## x\n\n{body}"));
    match <[_; 1]>::try_from(read.slides) {
        Ok([only]) if only.notes.is_empty() => Some(only.blocks),
        _ => None,
    }
}

/// Whether a slide asked for as a title and words has only the title again for words: it is better off with a layout
/// that wants no more than a title.
fn says_only_its_title(wanted: &Wanted) -> bool {
    let (title, body) = (slot(wanted, "title"), slot(wanted, "body"));
    wanted.layout == "title-body"
        && !body.is_empty()
        && cut(body).is_some_and(|all| {
            all.iter()
                .all(|words| repeats(&markdown::plain_inline(title), words))
        })
}

/// Chooses the layout of a slide that names none, from what is on it. `first` is the deck's first slide.
pub(super) fn settle(deck: &Deck, wanted: &mut Wanted, first: bool) -> Result<(), ToolError> {
    let theme = &deck.theme;
    if wanted.named && !says_only_its_title(wanted) {
        return Ok(());
    }
    if let Some(layout) = layout_of(theme, wanted) {
        wanted.layout = layout.to_owned();
        return Ok(());
    }
    let plain = |roles: &[&str]| wanted.content.keys().all(|r| roles.contains(&r.as_str()));
    let (title, body) = (slot(wanted, "title"), slot(wanted, "body"));
    if body.is_empty() && plain(&["title", "subtitle"]) && wanted.elements.is_empty() {
        if wanted.image.is_none() {
            // A sentence that begins with a figure is that figure, large, and what it counts.
            let figure = figure_title(&markdown::plain_inline(title)).filter(|_| {
                !first
                    && !wanted.content.contains_key("subtitle")
                    && theme.layout("big-number").is_some()
            });
            if let Some((number, label)) = figure {
                let words = |s: &str| markdown::escape_inline(s, false);
                wanted.content = [("number", words(&number)), ("label", words(&label))]
                    .map(|(role, said)| (role.to_owned(), said))
                    .into();
                wanted.layout = "big-number".to_owned();
                return Ok(());
            }
            let opening = if first { "title" } else { "section" };
            wanted.layout = opening.to_owned();
            return Ok(());
        }
        // A picture and its title: the picture as large as the margins allow, the title as its line.
        if theme.layout("image-caption").is_some() && !wanted.content.contains_key("subtitle") {
            wanted.layout = "image-caption".to_owned();
            if let Some(line) = wanted.content.remove("title") {
                wanted.content.insert("caption".to_owned(), line);
            }
            return Ok(());
        }
    }
    if wanted.image.is_some() {
        wanted.layout = "title-image".to_owned();
        return Ok(());
    }
    if body.is_empty() && !wanted.elements.is_empty() && plain(&["title"]) {
        wanted.layout = "title-only".to_owned();
        return Ok(());
    }
    if !plain(&["title", "body"]) || !wanted.elements.is_empty() {
        return Ok(());
    }
    let named = markdown::plain_inline(title);
    let Some(all) = cut(body) else {
        return Ok(());
    };
    let from: Vec<&Vec<Paragraph>> = all.iter().filter(|b| !repeats(&named, b)).collect();
    let blocks = blocks_of(theme, None, &from);
    // A picture is given as `image`; one written in the words is left as the agent wrote it.
    if blocks.iter().any(|b| matches!(b, Block::Image { .. })) {
        return Ok(());
    }
    let laid = layout_for(deck, &named, blocks, &from);
    let (picked, blocks) = (laid.pick, laid.blocks);
    let mut filled = fill(picked.layout, &named, &blocks)?;
    // The title as it was written, with its marks.
    let bare = markdown::escape_inline(&named, false);
    if let Some(words) = filled.content.values_mut().find(|words| **words == bare) {
        *words = title.to_owned();
    }
    wanted.layout = picked.layout.to_owned();
    wanted.shown = match (picked.part, table_in(&blocks), laid.little) {
        (Some((kind, items)), ..) => Some(Shown::Part(kind, items)),
        (None, Some(rows), _) => Some(Shown::Table(rows)),
        (_, _, Some(Little::Drawn(points))) => Some(Shown::Points(points)),
        (_, _, Some(Little::Words(text))) => {
            wanted.lead = Some(text);
            None
        }
        _ => None,
    };
    wanted.content = filled.content;
    Ok(())
}

/// The rows of the table among some blocks.
pub(super) fn table_in(blocks: &[Block]) -> Option<Vec<Vec<String>>> {
    blocks.iter().find_map(|b| match b {
        Block::Table(rows) => Some(rows.clone()),
        _ => None,
    })
}

/// Where a table or a chart stands: the layout's slot for it, or the room under the title.
fn seat(deck: &Deck, layout: &str, role: &str) -> Base {
    let mut base = Base::new("");
    let slot = deck.theme.layout(layout).and_then(|l| l.placeholder(role));
    let rect = match slot {
        Some(slot) => {
            base.placeholder = Some(role.to_owned());
            (slot.x, slot.y, slot.w, slot.h)
        }
        None => {
            let room = parts::room(&deck.theme, (deck.size.w, deck.size.h));
            (room.x, room.y, room.w, room.h)
        }
    };
    base.place(rect.0, rect.1, rect.2, rect.3)
}

/// A table with a header row, its columns as wide as their words want.
pub(super) fn table_element(deck: &Deck, layout: &str, rows: &[Vec<String>]) -> Element {
    let columns = rows.iter().map(Vec::len).max().unwrap_or(1).max(1);
    let cell = |words: Option<&String>| TableCell {
        text: Text::from_paragraphs(vec![Paragraph {
            runs: markdown::inline_runs(words.map_or("", String::as_str)),
            ..Paragraph::plain("")
        }]),
        ..empty_cell()
    };
    let mut base = seat(deck, layout, "table");
    let tallest = TALLEST_ROW * deck.size.w / crate::units::SLIDE_WIDTH * rows.len() as f64;
    base.h = base.h.map(|h| h.min(tallest));
    let width = base.w.unwrap_or_default();
    let mut table = TableEl {
        base,
        columns: vec![1.0; columns],
        rows: rows
            .iter()
            .map(|row| TableRow {
                cells: (0..columns).map(|c| cell(row.get(c))).collect(),
                ..TableRow::default()
            })
            .collect(),
        header_row: rows.len() > 1,
        table_style: None,
        extra: Extra::new(),
    };
    table.columns = table_fit::columns_for(&deck.theme, &table, width);
    Element::Table(table)
}

/// The chart, drawn from the numbers it is given.
fn chart_element(deck: &Deck, layout: &str, input: &ChartInput) -> Result<Element, ToolError> {
    let empty: ChartEl = serde_json::from_value(json!({
        "id": "", "kind": "bar", "categories": [], "series": []
    }))
    .map_err(|e| ToolError::new(e.to_string()))?;
    let (mut chart, _) = input.apply(&empty)?;
    chart.base = seat(deck, layout, "chart");
    Ok(Element::Chart(chart))
}

/// The operations that put what the slide shows on it.
pub(super) fn operations(
    deck: &Deck,
    layout: &str,
    shown: &Shown,
) -> Result<Vec<(String, Value)>, ToolError> {
    let add = |element: Element| -> Result<Vec<(String, Value)>, ToolError> {
        let element = serde_json::to_value(element).map_err(|e| ToolError::new(e.to_string()))?;
        Ok(vec![(
            "add_elements".to_owned(),
            json!({ "slide": "$1.slide", "elements": [element] }),
        )])
    };
    match shown {
        Shown::Part(kind, items) => Ok(vec![(
            "add_part".to_owned(),
            json!({ "slide": "$1.slide", "part": kind, "items": items }),
        )]),
        Shown::Points(points) => add((**points).clone()),
        Shown::Table(rows) => add(table_element(deck, layout, rows)),
        Shown::Chart(input) => add(chart_element(deck, layout, input)?),
    }
}
