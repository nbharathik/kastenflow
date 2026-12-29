//! Text fitting: what a box does with words that do not fit it.
//!
//! "Shrink text on overflow" sets the type, the space between lines and the indents
//! smaller until the words fit, and no smaller than half; the box's insets keep their
//! size. The editor asks the page how big words come out and finds the scale the same way
//! (`packages/slides-react/src/text/fit.ts`); a file is written with an estimate of it,
//! since there is no page to ask. "Resize shape to fit text" makes the box as tall as
//! its words, which the editor does while words are typed; a host with no page asks for
//! `needed_height`.

use std::collections::HashMap;

use crate::lint::estimate::{text_size, text_size_scaled};
use crate::model::{Deck, Element, Slide, Text, TextEl, TextFit, Theme};
use crate::resolve::box_in;

/// The least that "shrink text on overflow" sets type to, as a share of its size.
pub const MIN_SCALE: f64 = 0.5;

/// Scales are whole hundredths.
const STEPS: i32 = 100;

/// The largest scale from `MIN_SCALE` to 1, in hundredths, at which `fits` holds: 1 when it holds as
/// things stand, and `MIN_SCALE` when it does not hold even then. `fits` must hold at every scale
/// below one that holds.
pub fn largest_scale(fits: impl Fn(f64) -> bool) -> f64 {
    if fits(1.0) {
        return 1.0;
    }
    let floor = (MIN_SCALE * f64::from(STEPS)).ceil() as i32;
    if !fits(f64::from(floor) / f64::from(STEPS)) {
        return f64::from(floor) / f64::from(STEPS);
    }
    // `lo` fits and `hi` does not.
    let (mut lo, mut hi) = (floor, STEPS);
    while hi - lo > 1 {
        let mid = (lo + hi) / 2;
        if fits(f64::from(mid) / f64::from(STEPS)) {
            lo = mid;
        } else {
            hi = mid;
        }
    }
    f64::from(lo) / f64::from(STEPS)
}

/// How much more room than a box has the estimate of its words may ask for before they are shrunk: the
/// estimate is generous, and words it says overflow a little are, in a page that knows, likely to fit.
pub const ESTIMATE_SLACK: f64 = 1.06;

/// How much the type of `text`, set in the theme text style `base` in an area `width` by `height`
/// units, has to shrink to fit, as far as it can be told without a page to ask: the words are
/// measured by their typical widths, which is generous.
pub fn estimated_scale(theme: &Theme, base: &str, text: &Text, width: f64, height: f64) -> f64 {
    if !(width.is_finite() && height.is_finite()) || width <= 0.0 || height <= 0.0 {
        return 1.0;
    }
    let fits = |scale: f64| {
        text_size_scaled(theme, base, text, width, scale).height <= height * ESTIMATE_SLACK + 0.5
    };
    match steps_of(theme, base) {
        Some(steps) => steps
            .iter()
            .copied()
            .find(|scale| fits(*scale))
            .or(steps.last().copied())
            .unwrap_or(1.0),
        None => largest_scale(fits),
    }
}

/// Whether `text` fits an area `width` by `height` units at the smallest size a box may shrink it to, by the same estimate.
pub fn fits_smallest(theme: &Theme, base: &str, text: &Text, width: f64, height: f64) -> bool {
    let least = steps_of(theme, base)
        .and_then(|steps| steps.last().copied())
        .unwrap_or(MIN_SCALE);
    text_size_scaled(theme, base, text, width, least).height <= height * ESTIMATE_SLACK + 0.5
}

/// The group of texts of a slide that `text` shrinks with, if any: the columns of a layout, or the texts
/// of a ready-made part, which name the style they are set in. Only in the designs made for it, so that a
/// deck of an older one keeps its look. The renderer has the same rule (`fit-peers.ts`).
fn peer_group(theme: &Theme, element: &TextEl) -> Option<String> {
    if !theme.is_calm() || element.text.fit != Some(TextFit::Shrink) {
        return None;
    }
    if let Some(role) = element.base.placeholder.as_deref() {
        let slot = role.trim_end_matches(|c: char| c.is_ascii_digit());
        return matches!(slot, "body" | "label").then(|| format!("slot:{slot}"));
    }
    let style = element.text.paragraphs.first()?.style.as_deref()?;
    Some(format!("style:{style}"))
}

/// Every text in `elements`, those in groups included.
fn texts<'a>(elements: &'a [Element], found: &mut Vec<(&'a Element, &'a TextEl)>) {
    for element in elements {
        match element {
            Element::Text(text) => found.push((element, text)),
            other => texts(other.children(), found),
        }
    }
}

/// How far the texts of a slide that belong together are shrunk, by element id: as far as the one that
/// has to go furthest, so that two columns are never set in two sizes.
pub fn shared_scales(deck: &Deck, slide: &Slide) -> HashMap<String, f64> {
    let theme = &deck.theme;
    let mut found = Vec::new();
    texts(&slide.elements, &mut found);
    let grouped: Vec<(&Element, &TextEl, String)> = found
        .into_iter()
        .filter_map(|(element, text)| Some((element, text, peer_group(theme, text)?)))
        .collect();
    let mut least: HashMap<&str, f64> = HashMap::new();
    for (element, text, group) in &grouped {
        let Some(frame) = box_in(theme, &slide.layout, element) else {
            continue;
        };
        let style = text
            .base
            .placeholder
            .as_deref()
            .and_then(|role| {
                theme
                    .layout(&slide.layout)?
                    .placeholder(role)?
                    .style
                    .clone()
            })
            .unwrap_or_else(|| "body".to_owned());
        let own = estimated_scale(theme, &style, &text.text, frame.w, frame.h);
        let shared = least.entry(group.as_str()).or_insert(1.0);
        *shared = shared.min(own);
    }
    grouped
        .iter()
        .filter_map(|(_, text, group)| Some((text.base.id.clone(), *least.get(group.as_str())?)))
        .collect()
}

/// The scales words in the text style `base` may be shrunk to, when the style names its smallest size.
fn steps_of(theme: &Theme, base: &str) -> Option<Vec<f64>> {
    theme
        .text_style(base)
        .or_else(|| theme.text_style("body"))
        .and_then(|style| style.shrink_steps())
}

/// How tall words that came out `tall` units high are at the smallest size their box may shrink them to,
/// the insets left out of account. Smaller words also take fewer lines, which the estimate knows and a
/// measure at full size does not, so the measure is taken down as far as the estimate goes down.
pub fn least_height(theme: &Theme, base: &str, text: &Text, width: f64, tall: f64) -> f64 {
    let Some(least) = steps_of(theme, base).and_then(|steps| steps.last().copied()) else {
        return tall * MIN_SCALE;
    };
    let whole = text_size(theme, base, text, width).height;
    let shrunk = text_size_scaled(theme, base, text, width, least).height;
    if whole > 0.0 {
        tall * shrunk / whole
    } else {
        tall
    }
}

/// How tall a box `width` wide has to be to hold `text` set in `base`, insets included.
pub fn needed_height(theme: &Theme, base: &str, text: &Text, width: f64) -> f64 {
    text_size(theme, base, text, width).height
}

#[cfg(test)]
mod tests;
