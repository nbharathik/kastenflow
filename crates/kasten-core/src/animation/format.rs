//! Reading an animation's file, and where in it each part stands.

use std::ops::Range;

use serde_json::{Map, Value};
use slides_assets::sha256_hex;

use super::limits;
use super::settings::{self, Input, Step};
use crate::diagrams::markup;
use crate::error::{Error, Result};

/// A file as it was read.
#[derive(Debug, Clone, PartialEq)]
pub struct Animation {
    /// Every setting, those this version does not know as well.
    pub settings: Map<String, Value>,
    pub code: String,
    /// The still picture: the inside of the SVG after the program.
    pub still: String,
    pub width: u32,
    pub height: u32,
}

impl Animation {
    pub fn title(&self) -> &str {
        settings::title_of(&self.settings)
    }

    pub fn description(&self) -> Option<&str> {
        settings::text(&self.settings, "description").filter(|d| !d.trim().is_empty())
    }

    pub fn inputs(&self) -> Vec<Input> {
        settings::list(&self.settings, "inputs")
    }

    pub fn steps(&self) -> Vec<Step> {
        settings::list(&self.settings, "steps")
    }

    /// Whether the still was drawn from the code and inputs the file has now.
    pub fn is_drawn(&self) -> bool {
        let of = self.settings.get("still").and_then(|s| s.get("of"));
        of.and_then(Value::as_str) == Some(drawn_from(&self.code, &self.settings).as_str())
    }
}

pub(super) fn invalid(why: impl Into<String>) -> Error {
    Error::Invalid(why.into())
}

/// The length as a script counts it, so both readers draw the same line.
pub(super) fn length(text: &str) -> usize {
    text.chars().map(char::len_utf16).sum()
}

/// Where the parts of a file stand, in bytes.
pub(super) struct Parts {
    pub metadata: Range<usize>,
    /// Between the tags.
    pub settings: Range<usize>,
    pub code: Range<usize>,
    /// The end of the picture: where `</svg>` begins.
    pub end: usize,
}

pub(super) fn parts(text: &str) -> Result<Parts> {
    if length(text) > limits::FILE {
        return Err(invalid("This animation is too large"));
    }
    let tree = markup(text)
        .map_err(|why| invalid(format!("This file is not a readable picture. {why}")))?;
    let root = &tree.nodes[tree.root];
    if root.name != "svg" {
        return Err(invalid("This is not an SVG picture"));
    }
    let missing = || invalid("This picture holds no animation");
    let find = |name: &str| {
        tree.nodes
            .iter()
            .find(|n| n.name == name)
            .ok_or_else(missing)
    };
    let inside = |name: &str| {
        let node = find(name)?;
        let to = node.close.as_ref().map_or(node.open.end, |c| c.start);
        Ok::<_, Error>(node.open.end..to)
    };
    let settings = inside("kasten:settings")?;
    // A drawing program may keep a `<metadata>` of its own in the same file.
    let metadata = tree
        .nodes
        .iter()
        .filter(|n| n.name == "metadata")
        .map(|n| n.span())
        .find(|at| at.start < settings.start && at.end > settings.end)
        .ok_or_else(missing)?;
    Ok(Parts {
        settings,
        code: inside("kasten:code")?,
        metadata,
        end: root.close.as_ref().ok_or_else(missing)?.start,
    })
}

fn unescape(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    while let Some(at) = rest.find('&') {
        out.push_str(&rest[..at]);
        let tail = &rest[at + 1..];
        let end = tail.find(';').unwrap_or(0);
        let sign = match &tail[..end] {
            "lt" => Some('<'),
            "gt" => Some('>'),
            "amp" => Some('&'),
            "quot" => Some('"'),
            "apos" => Some('\''),
            name => name.strip_prefix('#').and_then(|n| {
                let code = match n.strip_prefix(['x', 'X']) {
                    Some(hex) => u32::from_str_radix(hex, 16).ok(),
                    None => n.parse().ok(),
                };
                code.and_then(char::from_u32)
            }),
        };
        match sign {
            Some(sign) => {
                out.push(sign);
                rest = &tail[end + 1..];
            }
            None => {
                out.push('&');
                rest = tail;
            }
        }
    }
    out.push_str(rest);
    out
}

/// The words inside an element: CDATA as it stands, anything else with its
/// escapes turned back. One line break at each end belongs to the file.
pub(super) fn words_in(inner: &str) -> String {
    let mut out = String::with_capacity(inner.len());
    if inner.contains("<![CDATA[") {
        let mut rest = inner;
        while let Some(from) = rest.find("<![CDATA[") {
            // White space round the sections only lays the file out.
            if !rest[..from].trim().is_empty() {
                out.push_str(&unescape(&rest[..from]));
            }
            let body = &rest[from + 9..];
            let to = body.find("]]>").unwrap_or(body.len());
            out.push_str(&body[..to]);
            rest = body.get(to + 3..).unwrap_or("");
        }
        if !rest.trim().is_empty() {
            out.push_str(&unescape(rest));
        }
    } else {
        out = unescape(inner);
    }
    let one = |s: &str| {
        s.strip_prefix("\r\n")
            .or(s.strip_prefix('\n'))
            .map(str::len)
    };
    if let Some(left) = one(&out) {
        out.drain(..out.len() - left);
    }
    if out.ends_with('\n') {
        out.pop();
        if out.ends_with('\r') {
            out.pop();
        }
    }
    out
}

/// Words as a CDATA block of lines of their own; `]]>` is split over two sections.
pub(super) fn cdata(words: &str) -> String {
    format!(
        "<![CDATA[\n{}\n]]>",
        words.replace("]]>", "]]]]><![CDATA[>")
    )
}

/// Reads a file; one that is not an animation is an error in plain words.
pub fn read(text: &str) -> Result<Animation> {
    let at = parts(text)?;
    let unreadable = || invalid("The settings of this animation cannot be read");
    let settings: Map<String, Value> =
        match serde_json::from_str(&words_in(&text[at.settings.clone()])) {
            Ok(Value::Object(settings)) => settings,
            _ => return Err(unreadable()),
        };
    let (width, height) = settings::size(&settings)?;
    Ok(Animation {
        code: words_in(&text[at.code.clone()]),
        still: text
            .get(at.metadata.end..at.end)
            .unwrap_or("")
            .trim()
            .to_owned(),
        settings,
        width,
        height,
    })
}

/// What a still is drawn from: the code and what its inputs say, as the first
/// 16 signs of a SHA-256.
pub fn drawn_from(code: &str, settings: &Map<String, Value>) -> String {
    let mut words = code.to_owned();
    for input in settings::list::<Input>(settings, "inputs") {
        let says = input.value.or(input.asset).unwrap_or_default();
        words.push_str(&format!("\0{}\0{}\0{says}", input.name, input.kind));
    }
    let mut hash = sha256_hex(words.as_bytes());
    hash.truncate(16);
    hash
}
