//! Layouts: filling a layout's slots with elements, and changing a slide's
//! layout without losing anything on it.

use std::collections::HashSet;

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use ts_rs::TS;

use super::geometry::{rect_of, set_rect};
use super::seated::{follow, lies_in, slot_rect};
use super::util::ids_on;
use super::{Cx, Op, Scope, op_types};
use crate::arrange::is_empty_slot;
use crate::composites::guess_language;
use crate::error::{Error, Result};
use crate::ids::{ELEMENT, IdGen};
use crate::markdown;
use crate::model::{
    Base, ChartEl, ChartKind, ChartSeries, CodeEl, Deck, Element, Extra, ImageEl, Layout, ListKind,
    Paragraph, PlaceholderDef, PlaceholderKind, Slide, TableEl, TableRow, TableStyle, Text,
    TextFit, Theme, empty_cell,
};

/// Paragraphs for a slot: `markdown` if there is any, otherwise one plain
/// empty paragraph to type into. The slot's list setting applies to the words
/// that are put in it, not to an empty slot: an empty body shows no bullet.
pub fn slot_text(list: Option<&ListKind>, markdown_text: Option<&str>) -> Text {
    let mut paragraphs = markdown_text.map(markdown::parse).unwrap_or_default();
    if paragraphs.is_empty() {
        return Text::from_paragraphs(vec![Paragraph::plain("")]);
    }
    for p in &mut paragraphs {
        if p.list.is_none() && p.style.is_none() {
            p.list = list.cloned();
        }
    }
    Text::from_paragraphs(paragraphs)
}

/// The words of the slot `def`: Markdown, except in a slot for code, whose lines are kept as they were
/// written, the space before them and all. Code in a fence is Markdown there too.
pub fn words_of(def: Option<&PlaceholderDef>, words: Option<&str>) -> Text {
    let is_code = def.is_some_and(|d| d.style.as_deref() == Some("code"));
    match words {
        Some(code) if is_code && !code.contains("```") && !code.trim().is_empty() => {
            Text::from_paragraphs(code.trim_end().lines().map(Paragraph::plain).collect())
        }
        _ => slot_text(def.and_then(|d| d.list.as_ref()), words),
    }
}

/// The block of code a slot for code holds when words come for it: the code of one fence, or the words
/// as they are written, coloured as any block is. None for words around code, which stay words.
fn code_block(def: &PlaceholderDef, words: Option<&str>) -> Option<Element> {
    if def.role != CODE_ROLE || def.style.as_deref() != Some(CODE_ROLE) {
        return None;
    }
    let words = words?.trim_end();
    let (language, code) = match words.trim_start().strip_prefix("```") {
        Some(fenced) => {
            let (language, body) = fenced.split_once('\n')?;
            (language.trim(), body.strip_suffix("```")?.trim_end())
        }
        None => ("", words.trim_start_matches(['\r', '\n'])),
    };
    if code.trim().is_empty() || code.contains("```") {
        return None;
    }
    let language = if language.is_empty() {
        guess_language(code)
    } else {
        language
    };
    Some(Element::Code(CodeEl {
        base: Base::new(""),
        language: language.to_owned(),
        code: code.to_owned(),
        theme: None,
        line_numbers: false,
        first_line: None,
        focus: Vec::new(),
        font_size: None,
        extra: Extra::new(),
    }))
}

/// The role of the slot that takes code; its text style has the same name.
const CODE_ROLE: &str = "code";

/// The roles of the slots that take a table and a chart.
pub(crate) const TABLE_ROLE: &str = "table";
pub(crate) const CHART_ROLE: &str = "chart";

/// What a table's or a chart's slot starts with: an empty table, or a chart of four sample columns to
/// write over. None for a slot of words.
fn starter(role: &str) -> Option<Element> {
    match role {
        TABLE_ROLE => Some(Element::Table(TableEl {
            base: Base::new(""),
            columns: vec![1.0; 3],
            rows: vec![
                TableRow {
                    cells: vec![empty_cell(); 3],
                    ..TableRow::default()
                };
                4
            ],
            header_row: true,
            table_style: Some(TableStyle::new("lines")),
            extra: Extra::new(),
        })),
        CHART_ROLE => Some(Element::Chart(ChartEl {
            base: Base::new(""),
            kind: ChartKind::Bar,
            title: None,
            categories: ["First", "Second", "Third", "Fourth"]
                .map(str::to_owned)
                .to_vec(),
            series: vec![ChartSeries {
                name: "Sample".to_owned(),
                values: vec![4.0, 7.0, 5.0, 9.0],
                ..ChartSeries::default()
            }],
            labels: true,
            legend: None,
            spec: None,
            extra: Extra::new(),
        })),
        _ => None,
    }
}

/// Whether an element is a slot's starter that nobody has touched.
fn is_starter(element: &Element) -> bool {
    let Some(mut fresh) = element.base().placeholder.as_deref().and_then(starter) else {
        return false;
    };
    let mut own = element.clone();
    for e in [&mut fresh, &mut own] {
        *e.base_mut() = Base::new("");
    }
    fresh == own
}

/// An element that fills a layout slot, holding `markdown` or empty.
pub fn placeholder_element(
    def: &PlaceholderDef,
    id: String,
    markdown_text: Option<&str>,
) -> Element {
    let mut base = Base::new(id);
    base.placeholder = Some(def.role.clone());
    if markdown_text.is_none_or(|words| words.trim().is_empty())
        && let Some(mut made) = starter(&def.role)
    {
        *made.base_mut() = base;
        return made;
    }
    if let Some(mut block) = code_block(def, markdown_text) {
        *block.base_mut() = base;
        return block;
    }
    match def.kind {
        PlaceholderKind::Image => Element::Image(ImageEl::slot(base)),
        PlaceholderKind::Text => {
            let mut text = words_of(Some(def), markdown_text);
            // A slot's words are made to fit it, as Google Slides does: a long title or a long list shrinks
            // instead of running past the edge. The slide number is only a number.
            if def.role != "number" {
                text.fit = Some(TextFit::Shrink);
            }
            Element::text_el(base, text)
        }
    }
}

op_types! {
    /// Puts a slide on another layout. What it holds moves to the matching
    /// slots; what has no slot stays where it was as an ordinary element.
    /// Nothing is deleted.
    pub struct SetLayout {
        pub slide: String,
        /// A layout of the deck's theme, such as `two-columns`.
        pub layout: String,
    }

    pub struct SetLayoutOutput {
        /// Ids of the empty slots added for the new layout.
        pub added: Vec<String>,
        /// Ids of elements whose slot the new layout lacks.
        pub detached: Vec<String>,
    }
}

/// The layouts a deck can use, for an error message.
pub fn layout_names(deck: &Deck) -> String {
    deck.theme
        .layouts
        .iter()
        .map(|l| l.name.as_str())
        .collect::<Vec<_>>()
        .join(", ")
}

impl Op for SetLayout {
    type Output = SetLayoutOutput;
    const NAME: &'static str = "set_layout";
    const ABOUT: &'static str = "Change a slide's layout. Content moves to the matching slots by role (title, body, ...); anything without a slot stays where it was as a plain element, and new empty slots are added. Nothing is deleted.";

    fn scope(&self, _: &Deck) -> Scope {
        Scope::slide(&self.slide)
    }

    fn run(self, cx: &mut Cx) -> Result<SetLayoutOutput> {
        let Deck { theme, slides, .. } = &mut *cx.deck;
        let slide = slides
            .iter_mut()
            .find(|s| s.id == self.slide)
            .ok_or_else(|| Error::no_slide(&self.slide))?;
        let new = theme.layout(&self.layout).cloned().ok_or_else(|| {
            Error::bad_input(
                Self::NAME,
                format!(
                    "the theme has no layout `{}`; it has: {}",
                    self.layout,
                    theme
                        .layouts
                        .iter()
                        .map(|l| l.name.as_str())
                        .collect::<Vec<_>>()
                        .join(", ")
                ),
            )
        })?;
        let Moved { added, detached } = put_on(cx.ids, theme, slide, &new);
        Ok(SetLayoutOutput { added, detached })
    }
}

/// What putting a slide on a layout did.
pub(crate) struct Moved {
    /// Ids of the empty slots added.
    pub added: Vec<String>,
    /// Ids of the elements whose slot the layout lacks.
    pub detached: Vec<String>,
}

/// Puts `slide` on the layout `new`, which is in `theme` or about to be. What fills a slot the
/// layout has stays in it, wherever the slot is now; what filled a slot it lacks stays where it was
/// as a plain element, pinned to the box the slide's old layout gave it (`theme` still has that
/// layout), and goes back into its slot when the slide comes to a layout that has it; slots
/// the slide lacks are added empty. Nothing is deleted but a slot nobody filled and a sample nobody touched.
pub(crate) fn put_on(ids: &mut IdGen, theme: &Theme, slide: &mut Slide, new: &Layout) -> Moved {
    // A sample table or chart nobody touched goes with the layout that brought it.
    slide.elements.retain(|e| {
        !is_starter(e)
            || e.base()
                .placeholder
                .as_deref()
                .is_some_and(|role| new.placeholder(role).is_some())
    });
    let detached = carry_over(theme, slide, new);
    slide.layout = new.name.clone();
    take_back(theme, slide, new);
    let added = add_missing_slots(ids, slide, new);
    Moved { added, detached }
}

/// Goes through what fills the slots of a slide that is about to be on `new`. What fills a slot that
/// `new` has goes where the slot is there. What fills one it lacks is let go of: it stays where it was
/// as a plain element, pinned to the box the slide's layout (which `theme` still has) gave it. A slot
/// with nothing in it goes: let go of, it would be a box no one can see that takes the clicks. Gives
/// the ids of the elements let go of.
pub(super) fn carry_over(theme: &Theme, slide: &mut Slide, new: &Layout) -> Vec<String> {
    slide.elements.retain(|e| {
        !is_empty_slot(e)
            || e.base()
                .placeholder
                .as_deref()
                .is_some_and(|role| new.placeholder(role).is_some())
    });
    let old = slide.layout.clone();
    let mut detached = Vec::new();
    for e in &mut slide.elements {
        let Some(role) = e.base().placeholder.clone() else {
            continue;
        };
        if let Some(def) = new.placeholder(&role) {
            if let Some(was) = theme.layout(&old).and_then(|l| l.placeholder(&role)) {
                follow(e, slot_rect(was), slot_rect(def));
            }
        } else {
            if let Some(r) = rect_of(theme, &old, e) {
                set_rect(e, r);
            }
            e.base_mut().placeholder = None;
            detached.push(e.id().to_owned());
        }
    }
    detached
}

/// Puts words in the slot of `layout` they came from, when nothing else fills it: they lie just where one
/// of the theme's layouts has that slot, which is where another layout let go of them.
fn take_back(theme: &Theme, slide: &mut Slide, layout: &Layout) {
    for def in &layout.placeholders {
        let filled = |e: &Element| e.base().placeholder.as_deref() == Some(def.role.as_str());
        if def.kind != PlaceholderKind::Text || slide.elements.iter().any(filled) {
            continue;
        }
        let places: Vec<_> = theme
            .layouts
            .iter()
            .filter_map(|l| l.placeholder(&def.role))
            .map(slot_rect)
            .collect();
        let words = slide.elements.iter_mut().find(|e| {
            matches!(e, Element::Text(_)) && places.iter().any(|place| lies_in(e, *place))
        });
        if let Some(e) = words {
            let base = e.base_mut();
            (base.x, base.y, base.w, base.h) = (None, None, None, None);
            base.placeholder = Some(def.role.clone());
        }
    }
}

/// Adds an empty element for each slot of `layout` that nothing on the slide fills, at the bottom
/// of the stack in the layout's order. Gives the ids made.
pub(super) fn add_missing_slots(
    ids: &mut IdGen,
    slide: &mut Slide,
    layout: &Layout,
) -> Vec<String> {
    let have: HashSet<String> = slide
        .elements
        .iter()
        .filter_map(|e| e.base().placeholder.clone())
        .collect();
    let mut taken = ids_on(slide);
    let mut added = Vec::new();
    for (at, def) in layout
        .placeholders
        .iter()
        .filter(|d| !have.contains(&d.role))
        .enumerate()
    {
        let id = ids.fresh(ELEMENT, |c| taken.contains(c));
        taken.insert(id.clone());
        added.push(id.clone());
        slide
            .elements
            .insert(at, placeholder_element(def, id, None));
    }
    added
}
