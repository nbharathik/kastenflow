//! A deck held against the page it was made from, for "Update from the page".

use slides_core::page::Sizes;
use wasm_bindgen::prelude::{JsValue, wasm_bindgen};

use super::{SlidesEngine, fail, json};

#[wasm_bindgen]
impl SlidesEngine {
    /// What differs between the deck and the page its slides were made from, as JSON (a list of `TalkChange`). `sizes`
    /// is `{"path": [w, h]}` as JSON; `page` is the page as the slides name it, the first one's when absent.
    #[wasm_bindgen(js_name = talkChanges)]
    pub fn talk_changes(
        &self,
        markdown: &str,
        title: &str,
        sizes: Option<String>,
        page: Option<String>,
    ) -> Result<String, JsValue> {
        let sizes: Sizes = match sizes {
            Some(text) => serde_json::from_str(&text)
                .map_err(|e| fail(slides_core::Error::bad_input("talkChanges", e)))?,
            None => Sizes::new(),
        };
        json(&slides_core::talk::changes(
            self.inner.deck(),
            markdown,
            title,
            page.as_deref(),
            &sizes,
        ))
    }
}
