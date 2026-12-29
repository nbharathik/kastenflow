//! Pictures on their way into a file the page makes: without what a camera wrote into them, and
//! without the part that was cropped away.

use wasm_bindgen::prelude::*;

/// The picture without the place, the time and the camera; nothing when it cannot be read.
#[wasm_bindgen(js_name = plainPicture)]
pub fn plain_picture(bytes: &[u8]) -> Option<Vec<u8>> {
    slides_pptx::photo::plain(bytes)
}

/// What is left of the picture once these parts of it are cut from its sides; nothing when it moves
/// or cannot be read.
#[wasm_bindgen(js_name = cutPicture)]
pub fn cut_picture(bytes: &[u8], left: f64, top: f64, right: f64, bottom: f64) -> Option<Vec<u8>> {
    slides_pptx::photo::cut_to(bytes, left, top, right, bottom)
}
