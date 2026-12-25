//! Pictures a deck names that are not in the store. Lint reads only the deck, so it cannot know; the tools, which have
//! the store at hand, add them to what lint found: such a picture is an empty box in front of the audience.

use std::collections::HashSet;

use super::store::Store;
use crate::lint::{Issue, Report, Severity};
use crate::model::{Deck, Element};

/// The rule these problems are reported under.
const RULE: &str = "missing-picture";
/// Where the pictures of a store are; an address or a picture written into the deck is not looked for.
const ASSETS: &str = "assets/";

/// A picture the deck names: the slide, the element (none for a background or the theme) and its path.
type Named = (String, Option<String>, String);

fn of_elements(slide: &str, list: &[Element], found: &mut Vec<Named>) {
    for e in list {
        let sources = match e {
            Element::Image(i) => [Some(i.src.as_str()), None],
            Element::Video(v) => [Some(v.src.as_str()), v.poster.as_deref()],
            Element::Embed(m) => [m.poster.as_deref(), None],
            _ => [None, None],
        };
        for src in sources.into_iter().flatten() {
            if src.starts_with(ASSETS) {
                found.push((slide.to_owned(), Some(e.id().to_owned()), src.to_owned()));
            }
        }
        of_elements(slide, e.children(), found);
    }
}

/// Every picture the deck names. Those the theme draws on every slide (a logo) are told once, on the first.
fn named(deck: &Deck) -> Vec<Named> {
    let mut found = Vec::new();
    if let Some(first) = deck.slides.first() {
        of_elements(&first.id, &deck.theme.master, &mut found);
        for theme in &mut found {
            theme.1 = None;
        }
    }
    for slide in &deck.slides {
        let image = slide.background.as_ref().and_then(|b| b.image.as_deref());
        if let Some(src) = image.filter(|src| src.starts_with(ASSETS)) {
            found.push((slide.id.clone(), None, src.to_owned()));
        }
        of_elements(&slide.id, &slide.elements, &mut found);
    }
    found
}

/// Adds an error to `report` for each picture of the deck that is not in the store.
pub(super) fn add_to(report: &mut Report, deck: &Deck, store: &mut dyn Store) {
    let named = named(deck);
    // The store is only looked through when there is something to look for.
    if named.is_empty() {
        return;
    }
    let Ok(assets) = store.assets() else {
        return;
    };
    let there: HashSet<String> = assets.into_iter().map(|a| a.path).collect();
    let missing: Vec<Issue> = named
        .into_iter()
        .filter(|(_, _, src)| !there.contains(src))
        .map(|(slide, element, src)| Issue {
            rule: RULE.to_owned(),
            severity: Severity::Error,
            slide,
            element,
            message: format!("There is no picture `{src}`, so nothing is drawn where it should be."),
            hint: Some(
                "Add it with add_asset, or name one that search_assets lists (replace_asset swaps it everywhere)."
                    .to_owned(),
            ),
        })
        .collect();
    if missing.is_empty() {
        return;
    }
    report.issues.splice(0..0, missing);
    // The order lint promises: the slides as they are in the deck, then errors first.
    let place = |id: &str| deck.slides.iter().position(|s| s.id == id);
    report.issues.sort_by_key(|i| (place(&i.slide), i.severity));
}
