//! Writing an animation: a new file, or a change that rewrites only the part
//! it is about and leaves every other byte alone.

use serde::Deserialize;
use serde_json::{Map, Value};

use super::format::{cdata, invalid, length, parts, read};
use super::{limits, settings};
use crate::diagrams::sanitize::sanitize;
use crate::error::Result;

const NAMESPACE: &str = "https://nbharathik.github.io/kastenflow/animation";

/// A new animation.
#[derive(Debug, Clone, Default, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct NewAnimation {
    /// `title`, and whatever else is to be set.
    pub settings: Map<String, Value>,
    pub code: String,
    /// The still picture; one that says the title stands in until the program is drawn.
    pub still: Option<String>,
}

/// A change to an animation: each part given takes the old one's place.
/// Settings are merged key by key, and one that is null is taken out.
#[derive(Debug, Clone, Default, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct AnimationEdit {
    pub code: Option<String>,
    pub settings: Option<Map<String, Value>>,
    pub still: Option<String>,
}

fn escape(text: &str) -> String {
    text.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
}

/// The top of a file: the size, the name and the words about it, where every
/// other program reads them.
fn head(settings: &Map<String, Value>) -> Result<String> {
    let (w, h) = settings::size(settings)?;
    let title = escape(settings::title_of(settings));
    let about = settings::text(settings, "description")
        .map(str::trim)
        .filter(|d| !d.is_empty())
        .map(|d| format!("<desc>{}</desc>\n", escape(d)))
        .unwrap_or_default();
    Ok(format!(
        "<svg xmlns=\"http://www.w3.org/2000/svg\" xmlns:kasten=\"{NAMESPACE}\" width=\"{w}\" height=\"{h}\" viewBox=\"0 0 {w} {h}\" role=\"img\">\n<title>{title}</title>\n{about}"
    ))
}

/// The picture shown until the program has been drawn once.
fn empty_still(settings: &Map<String, Value>) -> Result<String> {
    let (w, h) = settings::size(settings)?;
    let (x, y) = (f64::from(w) / 2.0, f64::from(h) / 2.0);
    let title = escape(settings::title_of(settings));
    Ok(format!(
        "<rect id=\"paper\" width=\"{w}\" height=\"{h}\" fill=\"#ffffff\"/>\n<text x=\"{x}\" y=\"{y}\" font-family=\"Inter, Helvetica, Arial, sans-serif\" font-size=\"30\" text-anchor=\"middle\" fill=\"#64615c\">{title}</text>"
    ))
}

/// The still with only what a drawing needs: nothing that runs, nothing from outside.
fn clean_still(still: &str) -> Result<String> {
    if length(still) > limits::STILL {
        return Err(invalid("The still picture is too large"));
    }
    let whole = if still.trim_start().starts_with("<svg") || still.trim_start().starts_with("<?xml")
    {
        still.to_owned()
    } else {
        format!(
            "<svg xmlns=\"http://www.w3.org/2000/svg\" xmlns:xlink=\"http://www.w3.org/1999/xlink\">{still}</svg>"
        )
    };
    let clean = sanitize(&whole)?.svg;
    let from = clean.find('>').map_or(0, |at| at + 1);
    let to = clean.rfind("</svg").unwrap_or(from).max(from);
    Ok(clean[from..to].trim().to_owned())
}

/// XML cannot hold some characters at all; a program can write them as escapes.
fn check_code(code: &str) -> Result<()> {
    if length(code) > limits::CODE {
        return Err(invalid("The code of an animation is at most 200 KB"));
    }
    let barred = |c: char| matches!(c, '\0'..='\u{8}' | '\u{b}' | '\u{c}' | '\u{e}'..='\u{1f}' | '\u{fffe}' | '\u{ffff}');
    if code.contains(barred) {
        return Err(invalid(
            "The code holds a character a file cannot keep. Write it as an escape such as \\u0007",
        ));
    }
    Ok(())
}

fn checked(text: String) -> Result<String> {
    if length(&text) > limits::FILE {
        return Err(invalid("This animation is too large"));
    }
    // What was written is what will be read: a file is never left that cannot be opened again.
    read(&text)?;
    Ok(text)
}

/// The text of a new file.
pub fn write(new: &NewAnimation) -> Result<String> {
    settings::check(&new.settings)?;
    check_code(&new.code)?;
    let still = match &new.still {
        Some(still) => clean_still(still)?,
        None => empty_still(&new.settings)?,
    };
    checked(format!(
        "{}<metadata>\n<kasten:animation version=\"1\">\n<kasten:settings>{}</kasten:settings>\n<kasten:code language=\"js\">{}</kasten:code>\n</kasten:animation>\n</metadata>\n{still}\n</svg>\n",
        head(&new.settings)?,
        cdata(&settings::to_text(&new.settings)?),
        cdata(&new.code),
    ))
}

/// `text` with a change made: every part that is not named stays byte for byte.
pub fn edit(text: &str, change: &AnimationEdit) -> Result<String> {
    let before = read(text)?;
    let mut out = text.to_owned();
    if let Some(still) = &change.still {
        let still = clean_still(still)?;
        let at = parts(&out)?;
        out.replace_range(at.metadata.end..at.end, &format!("\n{still}\n"));
    }
    if let Some(code) = change.code.as_ref().filter(|code| **code != before.code) {
        check_code(code)?;
        out.replace_range(parts(&out)?.code, &cdata(code));
    }
    if let Some(changes) = &change.settings {
        let mut next = before.settings;
        for (key, value) in changes {
            if value.is_null() {
                next.shift_remove(key);
            } else {
                next.insert(key.clone(), value.clone());
            }
        }
        settings::check(&next)?;
        let at = parts(&out)?;
        out.replace_range(at.settings, &cdata(&settings::to_text(&next)?));
        out.replace_range(..at.metadata.start, &head(&next)?);
    }
    checked(out)
}
