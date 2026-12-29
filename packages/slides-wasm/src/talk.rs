//! A talk written in a page: its slides, made one at a time as the page is typed. The page comes from the host; the
//! slides go back as JSON.

use serde::de::DeserializeOwned;
use slides_core::page::Sizes;
use slides_core::talk::{self, Maker, TalkPage, TalkSlide};
use slides_core::{Error, canonical};
use wasm_bindgen::prelude::{JsValue, wasm_bindgen};

use crate::{fail, json};

fn read<T: DeserializeOwned>(what: &str, text: &str) -> Result<T, JsValue> {
    serde_json::from_str(text).map_err(|e| fail(Error::bad_input(what, e.to_string())))
}

/// The slides a page makes, as JSON (`TalkSlide[]`).
#[wasm_bindgen(js_name = talkPlan)]
pub fn talk_plan(markdown: &str, title: &str) -> Result<String, JsValue> {
    json(&talk::plan(markdown, title))
}

/// Whether a paragraph with these words is said and not shown.
#[wasm_bindgen(js_name = isSpoken)]
pub fn is_spoken(text: &str) -> bool {
    talk::is_spoken(text)
}

/// Makes the slides of a talk in one theme.
#[wasm_bindgen]
pub struct TalkEngine {
    inner: Maker,
}

#[wasm_bindgen]
impl TalkEngine {
    /// In a built-in theme, by its name.
    pub fn create(theme: &str) -> Result<TalkEngine, JsValue> {
        Maker::named(theme)
            .map(|inner| TalkEngine { inner })
            .map_err(fail)
    }

    /// In the theme and the page size of a deck, given as the text of its file.
    #[wasm_bindgen(js_name = fromTemplate)]
    pub fn from_template(deck: &str) -> Result<TalkEngine, JsValue> {
        let deck = canonical::parse(deck).map_err(fail)?;
        Ok(TalkEngine {
            inner: Maker::new(deck.theme, deck.size),
        })
    }

    /// An empty deck in this theme, as JSON.
    pub fn deck(&self, title: &str) -> Result<String, JsValue> {
        json(&self.inner.deck(title))
    }

    /// A slide for each of `plan` (`TalkSlide[]`), as JSON; `sizes` are the pictures' sizes in pixels by their path.
    pub fn slides(&self, plan: &str, sizes: &str) -> Result<String, JsValue> {
        let plan: Vec<TalkSlide> = read("talk", plan)?;
        let sizes: Sizes = read("talk", sizes)?;
        json(
            &plan
                .iter()
                .map(|slide| self.inner.slide(slide, &sizes))
                .collect::<Vec<_>>(),
        )
    }

    /// The looks a slide could have, as JSON: `[{look, label, hint, slide}]`, the usual one first.
    pub fn looks(&self, slide: &str, sizes: &str) -> Result<String, JsValue> {
        let slide: TalkSlide = read("talk", slide)?;
        let sizes: Sizes = read("talk", sizes)?;
        json(&self.inner.looks(&slide, &sizes))
    }

    /// The text of a deck file with the slides of `plan`, each of which remembers `page`. `seed` starts the deck's id.
    pub fn text(&self, plan: &str, page: &str, sizes: &str, seed: f64) -> Result<String, JsValue> {
        let plan: Vec<TalkSlide> = read("talk", plan)?;
        let page: TalkPage = read("talk", page)?;
        let sizes: Sizes = read("talk", sizes)?;
        let deck = self.inner.full_deck(&plan, &page, &sizes, seed as u64);
        canonical::write(&deck).map_err(fail)
    }
}
