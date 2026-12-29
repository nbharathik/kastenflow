//! Making a new deck: the theme at the deck's size, and either one title slide or the theme's example
//! slides.

use std::collections::HashSet;

use super::Engine;
use super::layout::{CHART_ROLE, TABLE_ROLE, placeholder_element};
use super::util::assign_ids;
use crate::canonical::{FORMAT_VERSION, check_structure};
use crate::error::{Error, Result};
use crate::ids::{DECK, ELEMENT, IdGen, SLIDE};
use crate::model::{
    Base, ChartAxis, ChartEl, ChartEncoding, ChartKind, ChartSeries, ChartSpec, DECK_FIELD, Deck,
    Element, Extra, FORMAT_NAME, Layout, PlaceholderDef, Present, Size, Slide, TableCell, TableEl,
    TableRow, TableStyle, Text, Theme, empty_cell, shows_field,
};
use crate::parts::{self, PartItem};
use crate::resize::checked;
use crate::table_fit;
use crate::themes::{self, purposes, samples};

/// The name of a deck nobody has named. It is no title for a talk: the title slide of such a deck asks for one.
pub const UNTITLED: &str = "Untitled presentation";

/// What a new deck is made of.
#[derive(Clone, Debug)]
pub struct NewDeck<'a> {
    pub title: &'a str,
    /// A built-in theme, by name.
    pub theme: &'a str,
    /// Width and height in slide units; 960 by 540 when absent.
    pub size: Option<(f64, f64)>,
    /// Start with the example slides, a short talk that uses the theme's layouts, instead of a title
    /// slide alone.
    pub examples: bool,
    /// Starts the ids of everything new.
    pub seed: u64,
}

fn unknown_theme(name: &str) -> Error {
    Error::bad_input(
        "create_deck",
        format!(
            "there is no theme `{name}`; the themes are: {}",
            themes::all()
                .iter()
                .map(|t| t.name.clone())
                .collect::<Vec<_>>()
                .join(", ")
        ),
    )
}

/// A slide with the example's words in the slots of its layout, or of the layout it falls back to in
/// a theme without that one. Slots nothing is written for stay empty, a picture's among them.
fn slide_of(
    theme: &Theme,
    size: &Size,
    example: &samples::Example,
    title: &str,
    ids: &mut IdGen,
) -> Slide {
    let layout = theme
        .layout(example.layout)
        .or_else(|| theme.layout(example.or));
    let name = layout.map_or(example.or, |l| l.name.as_str());
    let mut slide = Slide::new(ids.fresh(SLIDE, |_| false), name);
    slide.notes = example.notes.to_owned();
    let Some(layout) = layout else {
        return slide;
    };
    let mut used = HashSet::new();
    for def in &layout.placeholders {
        let id = ids.fresh(ELEMENT, |c| used.contains(c));
        used.insert(id.clone());
        let words = example
            .content
            .iter()
            .find(|(role, _)| *role == def.role)
            .filter(|(_, words)| title != UNTITLED || *words != samples::TITLE)
            .map(|(_, words)| words.replace(samples::TITLE, title));
        let element = match &example.thing {
            samples::Thing::Table(rows) if def.role == TABLE_ROLE => {
                in_slot(table_of(theme, size, rows), def, id)
            }
            samples::Thing::Chart(points, format) if def.role == CHART_ROLE => {
                in_slot(chart_of(theme, points, format), def, id)
            }
            _ => placeholder_element(def, id, words.as_deref()),
        };
        slide.elements.push(element);
    }
    if let Some(mut free) = free_thing(theme, size, layout, &example.thing) {
        assign_ids(std::slice::from_mut(&mut free), &mut used, ids, false);
        slide.elements.push(free);
    }
    slide
}

fn in_slot(mut element: Element, def: &PlaceholderDef, id: String) -> Element {
    let base = element.base_mut();
    base.id = id;
    base.placeholder = Some(def.role.clone());
    element
}

/// A thing whose layout has no slot for it, placed in the room under the title.
fn free_thing(
    theme: &Theme,
    size: &Size,
    layout: &Layout,
    thing: &samples::Thing,
) -> Option<Element> {
    let room = parts::room(theme, (size.w, size.h));
    let mut element = match thing {
        samples::Thing::Table(rows) if layout.placeholder(TABLE_ROLE).is_none() => {
            table_of(theme, size, rows)
        }
        samples::Thing::Chart(points, format) if layout.placeholder(CHART_ROLE).is_none() => {
            chart_of(theme, points, format)
        }
        samples::Thing::Part(kind, entries) => {
            let items: Vec<PartItem> = entries
                .iter()
                .map(|(title, text)| PartItem::new(title, Some(text)))
                .collect();
            return Some(parts::part(theme, *kind, &items, room));
        }
        _ => return None,
    };
    let base = element.base_mut();
    (base.x, base.y, base.w, base.h) = (Some(room.x), Some(room.y), Some(room.w), Some(room.h));
    Some(element)
}

fn table_of(theme: &Theme, size: &Size, rows: &[&[&str]]) -> Element {
    let cells = |row: &&[&str]| TableRow {
        cells: row
            .iter()
            .map(|words| TableCell {
                text: Text::plain(*words),
                ..empty_cell()
            })
            .collect(),
        ..TableRow::default()
    };
    let mut table = TableEl {
        base: Base::new(""),
        columns: vec![1.0; rows.first().map_or(1, |r| r.len())],
        rows: rows.iter().map(cells).collect(),
        header_row: true,
        table_style: Some(TableStyle::new("lines")),
        extra: Extra::new(),
    };
    table.columns = table_fit::columns_for(theme, &table, parts::room(theme, (size.w, size.h)).w);
    Element::Table(table)
}

fn chart_of(theme: &Theme, points: &[(&str, f64)], format: &str) -> Element {
    let axis = ChartAxis {
        format: Some(format.to_owned()),
        ..ChartAxis::default()
    };
    Element::Chart(ChartEl {
        base: Base::new(""),
        kind: ChartKind::Bar,
        title: None,
        categories: points.iter().map(|(name, _)| (*name).to_owned()).collect(),
        series: vec![ChartSeries {
            name: String::new(),
            values: points.iter().map(|(_, value)| *value).collect(),
            ..ChartSeries::default()
        }],
        // An earlier design has a scale of its own at the side, and small numbers at the columns.
        labels: theme.is_calm(),
        legend: None,
        spec: Some(ChartSpec {
            encoding: Some(ChartEncoding {
                y: Some(axis),
                ..ChartEncoding::default()
            }),
            // The last column is the point of the chart.
            highlight: points.len().checked_sub(1),
            ..ChartSpec::default()
        }),
        extra: Extra::new(),
    })
}

impl Engine {
    /// A new deck of the named theme, with a title slide.
    pub fn create(title: &str, theme: &str, seed: u64) -> Result<Engine> {
        Engine::create_with(&NewDeck {
            title,
            theme,
            size: None,
            examples: false,
            seed,
        })
    }

    /// A new deck of the named theme at the size asked for, with a title slide or with the
    /// theme's example slides. It has nothing to undo.
    pub fn create_with(new: &NewDeck) -> Result<Engine> {
        let (w, h) = match new.size {
            Some((w, h)) => checked(w, h).map_err(|m| Error::bad_input("create_deck", m))?,
            None => (crate::units::SLIDE_WIDTH, crate::units::SLIDE_HEIGHT),
        };
        let size = Size {
            w,
            h,
            extra: Extra::new(),
        };
        let theme =
            themes::by_name_sized(new.theme, &size).ok_or_else(|| unknown_theme(new.theme))?;
        let mut ids = IdGen::new(new.seed);
        let slides = if new.examples {
            samples::EXAMPLES
                .iter()
                .map(|example| slide_of(&theme, &size, example, new.title, &mut ids))
                .collect()
        } else {
            let title = samples::Example {
                layout: "title",
                or: "title",
                content: &[("title", samples::TITLE)],
                thing: samples::Thing::None,
                notes: "",
            };
            vec![slide_of(&theme, &size, &title, new.title, &mut ids)]
        };
        let numbered = theme.master.iter().any(|e| shows_field(e, DECK_FIELD));
        let deck = Deck {
            format: FORMAT_NAME.to_owned(),
            format_version: FORMAT_VERSION,
            id: ids.fresh(DECK, |_| false),
            title: new.title.to_owned(),
            size,
            theme,
            slides,
            sections: Vec::new(),
            archive: Vec::new(),
            // A new deck shows no slide numbers, except in a design whose foot names the talk: the page belongs to
            // it. A deck read from a file keeps what the file says.
            present: Present {
                slide_numbers: numbered,
                ..Present::default()
            },
            extra: Extra::new(),
        };
        Ok(Engine::from_parts(deck, ids))
    }

    /// This deck, just made, with the empty slides of a talk for `purpose` in place of the slides it has: its
    /// own look, page size and title, and a hint in every slot. It has nothing to undo.
    pub fn starting_for(self, purpose: &str, seed: u64) -> Result<Engine> {
        let purpose = purposes::by_name(purpose).ok_or_else(|| {
            Error::bad_input("create_deck", format!("there is no purpose `{purpose}`"))
        })?;
        let mut deck = self.into_deck();
        let mut ids = IdGen::new(seed);
        deck.slides = purposes::slides(purpose, &deck.theme, &deck.title, &mut ids);
        if deck.slides.is_empty() {
            return Err(Error::bad_input(
                "create_deck",
                "the template has no layouts",
            ));
        }
        // The slides a template's sections were made of are gone.
        deck.sections.clear();
        check_structure(&deck)?;
        Ok(Engine::from_parts(deck, ids))
    }
}
