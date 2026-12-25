//! What the page around a drawn smart page wrote down about it, read out of
//! the text the browser gives back. The smart page can put anything in here
//! about itself, so every piece is held to a shape and a size.

use serde::{Deserialize, Serialize};

/// Where it stands in the browser's text. It comes before anything of the
/// page's, which is in a frame and so not in this text at all.
const OPEN: &str = "<pre id=\"kf-said\" hidden=\"\">";
/// The most characters of the page's own text an agent is given.
const TEXT: usize = 6000;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub(crate) struct PageError {
    pub kind: String,
    pub message: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub source: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub line: Option<u32>,
}

#[derive(Debug, Default, Deserialize)]
#[serde(default)]
struct Page {
    title: String,
    text: String,
    cut: bool,
    height: f64,
    errors: Vec<PageError>,
}

#[derive(Debug, Default, Deserialize)]
#[serde(default)]
struct Raw {
    end: String,
    asks: Vec<String>,
    writes: Vec<String>,
    left: Vec<String>,
    page: Option<Page>,
}

#[derive(Debug, Default, PartialEq)]
pub(crate) struct Said {
    /// How the wait for the page ended: `settled`, `silent`, `left` or `broken`.
    pub end: String,
    /// What it asked for and got no answer to, as `[kind, arguments]` in JSON.
    pub asks: Vec<String>,
    /// The changes it tried to make.
    pub writes: Vec<String>,
    /// What it names that is not in the picture.
    pub left: Vec<String>,
    pub title: String,
    pub text: String,
    pub cut: bool,
    pub height: u32,
    pub errors: Vec<PageError>,
}

/// `%20` and its kin as the text they stand for.
fn decoded(text: &str) -> Option<String> {
    let mut out = Vec::with_capacity(text.len());
    let mut bytes = text.bytes();
    while let Some(byte) = bytes.next() {
        if byte == b'%' {
            let hex = [bytes.next()?, bytes.next()?];
            out.push(u8::from_str_radix(std::str::from_utf8(&hex).ok()?, 16).ok()?);
        } else {
            out.push(byte);
        }
    }
    String::from_utf8(out).ok()
}

/// `text` cut to `most` characters.
fn short(text: &str, most: usize) -> String {
    text.chars().take(most).collect()
}

fn list(items: Vec<String>, most: usize, long: usize) -> Vec<String> {
    items.iter().take(most).map(|i| short(i, long)).collect()
}

impl Said {
    pub fn read(dom: &str) -> Option<Said> {
        let rest = &dom[dom.find(OPEN)? + OPEN.len()..];
        let raw: Raw = serde_json::from_str(&decoded(&rest[..rest.find('<')?])?).ok()?;
        let page = raw.page.unwrap_or_default();
        let mut errors = page.errors;
        errors.truncate(30);
        for error in &mut errors {
            error.kind = short(&error.kind, 30);
            error.message = short(&error.message, 500);
            error.source = error.source.take().map(|s| short(&s, 120));
        }
        let text = short(&page.text, TEXT);
        Some(Said {
            end: raw.end,
            asks: raw.asks.into_iter().take(40).collect(),
            writes: list(raw.writes, 20, 30),
            left: list(raw.left, 30, 200),
            title: short(&page.title, 200),
            cut: page.cut || text.len() < page.text.len(),
            text,
            // A float to an integer keeps within the integer's range.
            height: page.height as u32,
            errors,
        })
    }
}
