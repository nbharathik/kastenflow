//! Citing works on a slide: the keys go in the slide's footer citation.

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use ts_rs::TS;

use super::util::ids_on;
use super::{Cx, Op, Scope, op_types};
use crate::error::{Error, Result};
use crate::ids::ELEMENT;
use crate::ids::IdGen;
use crate::model::{Base, CitationEl, CitationStyle, Deck, Element, Extra, Size, Slide, Theme};
use crate::page::lift_citations;

/// The name a footer citation is given, so it is found again.
const FOOTER_NAME: &str = "citations";
/// Where the footer stands: the side margin of the built-in layouts, the height of one line
/// of the citation style with its insets (the strip under the content of the built-in layouts,
/// which end 48 units above the bottom), and the space under it, which is what lint asks to be
/// kept round anything on a slide.
const SIDE: f64 = 64.0;
const HEIGHT: f64 = 24.0;
const BELOW: f64 = 24.0;
/// The height of that line in the designs, whose smallest type is larger.
const CALM_HEIGHT: f64 = 28.0;
/// The room kept clear of whatever the theme draws in the footer, such as the slide number.
const CLEAR: f64 = 8.0;
/// The longest a key is.
const LONGEST_KEY: usize = 200;

op_types! {
    /// Cites works on a slide by their BibTeX keys.
    pub struct AddCitation {
        pub slide: String,
        /// BibTeX keys, such as `vaswani2017attention`. Keys the slide already cites are not added twice.
        pub keys: Vec<String>,
        /// How the footer writes them: `short` (the default for a new one), `full` or `numbered`.
        /// An existing footer keeps its format unless this is given.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        pub format: Option<CitationStyle>,
    }

    pub struct AddedCitation {
        /// The citation element that holds the keys now.
        pub id: String,
        /// Whether the slide had no footer citation, so one was made.
        pub created: bool,
        /// The keys that were not there yet.
        pub added: Vec<String>,
    }
}

/// A key as it is kept, or why it cannot be one.
fn checked(key: &str) -> std::result::Result<String, String> {
    let key = key.trim();
    if key.is_empty() {
        return Err("a key is not empty".to_owned());
    }
    if key.chars().count() > LONGEST_KEY {
        return Err(format!("`{key}` is too long to be a BibTeX key"));
    }
    if key
        .chars()
        .any(|c| c.is_whitespace() || c.is_control() || matches!(c, ',' | '{' | '}'))
    {
        return Err(format!(
            "`{key}` cannot be a BibTeX key: a key has no spaces, commas or braces"
        ));
    }
    Ok(key.to_owned())
}

/// The citations on a slide, in groups too, that are not lists, and how low each stands.
fn footers(elements: &[Element], out: &mut Vec<(String, bool, f64)>) {
    for element in elements {
        if let Element::Citation(c) = element
            && c.format != Some(CitationStyle::List)
        {
            let base = &c.base;
            let bottom = base.y.unwrap_or(0.0) + base.h.unwrap_or(0.0);
            out.push((
                base.id.clone(),
                base.name.as_deref() == Some(FOOTER_NAME),
                bottom,
            ));
        }
        footers(element.children(), out);
    }
}

/// The footer citation of a slide: the one named `citations`, else the lowest.
fn footer_of(slide: &Slide) -> Option<String> {
    let mut all = Vec::new();
    footers(&slide.elements, &mut all);
    all.iter()
        .find(|(_, named, _)| *named)
        .or_else(|| all.iter().max_by(|a, b| a.2.total_cmp(&b.2)))
        .map(|(id, _, _)| id.clone())
}

/// Where a new footer citation goes: along the bottom margin, stopping short of what the theme draws there.
fn footer_box(size: &Size, theme: &Theme) -> (f64, f64, f64, f64) {
    let (width, height) = (size.w, size.h);
    let calm = theme.is_calm();
    let tall = if calm { CALM_HEIGHT } else { HEIGHT };
    let mut y = (height - tall - BELOW).max(0.0);
    if calm {
        // Over what a design writes along the left of its foot: a rule, the name of the talk.
        let foot = theme.master.iter().filter_map(|e| e.base().rect());
        y = foot
            .filter(|(x, top, ..)| *x <= SIDE && *top > height / 2.0 && *top < y + tall)
            .map(|(_, top, ..)| (top - tall).max(0.0))
            .fold(y, f64::min);
    }
    let mut right = width - SIDE;
    for element in &theme.master {
        if let Some((x, top, _, h)) = element.base().rect()
            && top < y + tall
            && top + h > y
            && x > SIDE
        {
            right = right.min(x - CLEAR);
        }
    }
    (SIDE, y, (right - SIDE).max(SIDE), tall)
}

impl Op for AddCitation {
    type Output = AddedCitation;
    const NAME: &'static str = "add_citation";
    const ABOUT: &'static str = "Cite works on a slide by BibTeX key: the keys go in the slide's footer citation (the one named `citations`), made along the bottom margin when the slide has none. Keys already cited are not added twice. `format` is short (Vaswani et al., 2017 (NeurIPS); the default for a new footer), full or numbered ([1]); an existing footer keeps its format unless you give one. Use it for every figure, quote or claim taken from a paper. The keys must be in the bibliography: lint reports one that is not. For a references slide add a citation element with format list.";

    fn scope(&self, _: &Deck) -> Scope {
        Scope::slide(&self.slide)
    }

    fn run(self, cx: &mut Cx) -> Result<AddedCitation> {
        if self.keys.is_empty() {
            return Err(Error::bad_input(Self::NAME, "give at least one key"));
        }
        if self.format == Some(CitationStyle::List) {
            return Err(Error::bad_input(
                Self::NAME,
                "a footer is short, full or numbered; a list is for a references slide, which add_elements makes with a citation element of format list",
            ));
        }
        let mut keys: Vec<String> = Vec::new();
        for key in &self.keys {
            let key = checked(key).map_err(|m| Error::bad_input(Self::NAME, m))?;
            if !keys.contains(&key) {
                keys.push(key);
            }
        }
        let Deck {
            size,
            theme,
            slides,
            ..
        } = &mut *cx.deck;
        let slide = slides
            .iter_mut()
            .find(|s| s.id == self.slide)
            .ok_or_else(|| Error::no_slide(&self.slide))?;
        cite(size, theme, slide, keys, self.format, cx.ids)
    }
}

/// Puts keys in the footer citation of a slide, and makes one when it has none.
fn cite(
    size: &Size,
    theme: &Theme,
    slide: &mut Slide,
    keys: Vec<String>,
    format: Option<CitationStyle>,
    ids: &mut IdGen,
) -> Result<AddedCitation> {
    let (x, y, w, h) = footer_box(size, theme);
    if let Some(id) = footer_of(slide) {
        let Some(Element::Citation(footer)) = slide.element_mut(&id) else {
            return Err(Error::no_element(&slide.id, &id));
        };
        let added: Vec<String> = keys
            .into_iter()
            .filter(|key| !footer.keys.contains(key))
            .collect();
        footer.keys.extend(added.iter().cloned());
        if let Some(format) = format {
            footer.format = Some(format);
        }
        return Ok(AddedCitation {
            id,
            created: false,
            added,
        });
    }
    let taken = ids_on(slide);
    let id = ids.fresh(ELEMENT, |c| taken.contains(c));
    let mut base = Base::new(id.clone()).place(x, y, w, h);
    base.name = Some(FOOTER_NAME.to_owned());
    slide.elements.push(Element::Citation(CitationEl {
        base,
        keys: keys.clone(),
        format,
        links: false,
        extra: Extra::new(),
    }));
    Ok(AddedCitation {
        id,
        created: true,
        added: keys,
    })
}

/// The works a page cites in the words it put on a slide go in the slide's footer citation, out of the words.
pub(crate) fn cite_from_words(size: &Size, theme: &Theme, slide: &mut Slide, ids: &mut IdGen) {
    let mut keys: Vec<String> = Vec::new();
    for element in &mut slide.elements {
        for key in lift_citations(element) {
            if !keys.contains(&key) {
                keys.push(key);
            }
        }
    }
    cite_keys(size, theme, slide, keys, ids);
}

/// The same for works that were taken out of the words already.
pub(crate) fn cite_keys(
    size: &Size,
    theme: &Theme,
    slide: &mut Slide,
    keys: Vec<String>,
    ids: &mut IdGen,
) {
    let keys: Vec<String> = keys.iter().filter_map(|key| checked(key).ok()).collect();
    if !keys.is_empty() {
        // The footer it finds or makes is on this slide, so there is nothing it could miss.
        let _ = cite(size, theme, slide, keys, None, ids);
    }
}
