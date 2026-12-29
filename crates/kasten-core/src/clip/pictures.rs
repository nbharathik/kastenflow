//! The web pictures a Markdown text shows, `![alt](https://…)`, and putting
//! another address in the place of one. Only the address between the
//! parentheses is ever touched, and only of a picture the page really shows:
//! code that holds the same characters is a person's text, not a picture.

use std::collections::HashMap;
use std::ops::Range;

use slides_assets::probe::{self, Kind};

use crate::extract::fence_after;

/// Smaller than this both ways is a tracking dot or an icon, not a picture.
const TINY: u32 = 32;
/// Thinner than this is a line drawn with a picture.
const THIN: u32 = 3;

/// A web picture fetched to be kept: its address as the page writes it, the
/// name to keep it under and its bytes.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WebPicture {
    pub address: String,
    pub name: String,
    pub bytes: Vec<u8>,
}

/// A picture's kind as a file extension and the bytes to keep. What a site
/// says it sent is not asked: the bytes tell. A drawing (SVG) is kept only when
/// it holds nothing but a drawing, since it can carry scripts and call elsewhere.
/// None for everything that is not a whole picture.
pub fn picture_of(bytes: &[u8]) -> Option<(&'static str, Vec<u8>)> {
    let kind = probe::sniff(bytes)?;
    probe::dimensions(bytes)?;
    let ext = match kind {
        Kind::Png => "png",
        Kind::Jpeg => "jpg",
        Kind::Gif => "gif",
        Kind::Webp => "webp",
        Kind::Avif => "avif",
        Kind::Bmp => "bmp",
        Kind::Svg => {
            let clean = crate::diagrams::sanitize::sanitize(std::str::from_utf8(bytes).ok()?);
            let clean = clean.ok().filter(|done| done.removed.is_empty())?;
            return Some(("svg", clean.svg.into_bytes()));
        }
    };
    Some((ext, bytes.to_vec()))
}

/// Whether a picture is worth keeping with a page: not a tracking dot, an
/// icon or a line.
pub fn worth_keeping(bytes: &[u8]) -> bool {
    probe::dimensions(bytes).is_some_and(|(w, h)| w.max(h) >= TINY && w.min(h) >= THIN)
}

/// `line` without the quote marks, list marks and spaces in front, so a fence
/// inside a quote or a list is seen as one.
fn inner(line: &str) -> &str {
    let mut rest = line;
    loop {
        rest = rest.trim_start();
        let digits = rest.bytes().take_while(u8::is_ascii_digit).count();
        rest = if let Some(after) = rest.strip_prefix('>') {
            after
        } else if let Some(after) = ["- ", "* ", "+ "].iter().find_map(|m| rest.strip_prefix(m)) {
            after
        } else if (1..10).contains(&digits)
            && (rest[digits..].starts_with(". ") || rest[digits..].starts_with(") "))
        {
            &rest[digits + 2..]
        } else {
            return rest;
        };
    }
}

fn starts_list(line: &str) -> bool {
    let line = line.trim_start().trim_start_matches(['>', ' ']);
    let digits = line.bytes().take_while(u8::is_ascii_digit).count();
    ["- ", "* ", "+ "].iter().any(|m| line.starts_with(m))
        || (digits > 0 && [". ", ") "].iter().any(|m| line[digits..].starts_with(m)))
}

/// The stretches of `text` that are not code blocks: runs of lines with no
/// blank line in them, which is as far as a code span can reach.
fn prose(text: &str) -> Vec<Range<usize>> {
    let mut out: Vec<Range<usize>> = Vec::new();
    let mut open = false;
    let mut fence = None;
    let mut in_list = false;
    let mut at = 0;
    for raw in text.split_inclusive('\n') {
        let range = at..at + raw.len();
        at = range.end;
        let line = raw.trim_end_matches(['\n', '\r']);
        let (after, marker) = fence_after(fence, inner(line));
        fence = after;
        let blank = line.trim().is_empty();
        if marker || fence.is_some() || blank {
            open = false;
            continue;
        }
        let deep = line.starts_with("    ") || line.trim_start_matches(' ').starts_with('\t');
        if starts_list(line) && !(deep && !in_list) {
            in_list = true;
        } else if !line.starts_with([' ', '\t']) {
            in_list = false;
        }
        // Four spaces after a blank line are code, but for the lines of a list.
        if deep && !in_list && !open {
            continue;
        }
        match out.last_mut() {
            Some(last) if open => last.end = range.end,
            _ => out.push(range),
        }
        open = true;
    }
    out
}

/// `text` with its code spans blanked, byte for byte as long as before.
fn without_spans(text: &str) -> Vec<u8> {
    let mut out = text.as_bytes().to_vec();
    let run = |bytes: &[u8], at: usize| bytes[at..].iter().take_while(|b| **b == b'`').count();
    let mut i = 0;
    while i < out.len() {
        match out[i] {
            b'\\' => i += 2,
            b'`' => {
                let ticks = run(&out, i);
                let mut j = i + ticks;
                let mut close = None;
                while j < out.len() {
                    if out[j] != b'`' {
                        j += 1;
                        continue;
                    }
                    let n = run(&out, j);
                    if n == ticks {
                        close = Some(j + n);
                        break;
                    }
                    j += n;
                }
                if let Some(end) = close {
                    out[i..end].fill(b' ');
                    i = end;
                } else {
                    i += ticks;
                }
            }
            _ => i += 1,
        }
    }
    out
}

/// Just past the `]` that closes an alt text starting at `from`.
fn after_alt(bytes: &[u8], from: usize) -> Option<usize> {
    let mut depth = 0usize;
    let mut i = from;
    while i < bytes.len() {
        match bytes[i] {
            b'\\' => i += 1,
            b'[' => depth += 1,
            b']' if depth == 0 => return Some(i + 1),
            b']' => depth -= 1,
            _ => {}
        }
        i += 1;
    }
    None
}

/// Where the address that starts after a `(` at `from` stands.
fn address_at(bytes: &[u8], from: usize) -> Option<Range<usize>> {
    let space = |b: &u8| b.is_ascii_whitespace();
    let start = from + bytes[from..].iter().take_while(|b| space(b)).count();
    let (range, after) = if bytes.get(start) == Some(&b'<') {
        let end = start + 1 + bytes[start + 1..].iter().position(|b| *b == b'>')?;
        (start + 1..end, end + 1)
    } else {
        let mut depth = 0usize;
        let mut end = start;
        while let Some(b) = bytes.get(end) {
            match b {
                b'(' => depth += 1,
                b')' if depth == 0 => break,
                b')' => depth -= 1,
                b if space(b) => break,
                _ => {}
            }
            end += 1;
        }
        (start..end, end)
    };
    // Never closed: text, not a picture.
    bytes[after..].contains(&b')').then_some(range)
}

/// Where the address of each picture in `text` stands, in order.
fn spots(text: &str) -> Vec<Range<usize>> {
    let mut out = Vec::new();
    for part in prose(text) {
        let bytes = without_spans(&text[part.clone()]);
        let mut i = 0;
        while i + 1 < bytes.len() {
            if bytes[i] == b'\\' {
                i += 2;
                continue;
            }
            if &bytes[i..i + 2] != b"![" {
                i += 1;
                continue;
            }
            i += 2;
            let Some(close) = after_alt(&bytes, i) else {
                continue;
            };
            if bytes.get(close) == Some(&b'(')
                && let Some(found) = address_at(&bytes, close + 1)
            {
                i = found.end;
                out.push(part.start + found.start..part.start + found.end);
            }
        }
    }
    out
}

/// The web addresses of the pictures `markdown` shows, each once, in order.
pub fn web_pictures(markdown: &str) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for spot in spots(markdown) {
        let address = &markdown[spot];
        let lower = address.to_ascii_lowercase();
        if (lower.starts_with("https://") || lower.starts_with("http://"))
            && !out.iter().any(|have| have == address)
        {
            out.push(address.to_owned());
        }
    }
    out
}

/// `markdown` with the address of each picture that `to` names replaced, and
/// nothing else changed.
pub(crate) fn with_addresses(markdown: &str, to: &HashMap<&str, String>) -> String {
    let mut out = String::with_capacity(markdown.len());
    let mut from = 0;
    for spot in spots(markdown) {
        if let Some(new) = to.get(&markdown[spot.clone()]) {
            out.push_str(&markdown[from..spot.start]);
            out.push_str(new);
            from = spot.end;
        }
    }
    out.push_str(&markdown[from..]);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    const A: &str = "https://example.com/a.png";

    fn swapped(text: &str) -> String {
        with_addresses(text, &HashMap::from([(A, "../assets/a.png".to_owned())]))
    }

    #[test]
    fn finds_and_swaps_the_addresses_of_pictures() {
        let text = format!(
            "One ![a \\] b]({A}) and [link]({A}).\n\n> ![]({A} \"Title\")\n\n- item\n\n    ![in a list](<{A}>)\n\n![other](https://example.com/b.png) ![mine](../assets/x.png)\n"
        );
        assert_eq!(web_pictures(&text), [A, "https://example.com/b.png"]);
        let new = "../assets/a.png";
        assert_eq!(
            swapped(&text),
            format!(
                "One ![a \\] b]({new}) and [link]({A}).\n\n> ![]({new} \"Title\")\n\n- item\n\n    ![in a list](<{new}>)\n\n![other](https://example.com/b.png) ![mine](../assets/x.png)\n"
            )
        );
    }

    #[test]
    fn leaves_code_and_plain_words_alone() {
        for text in [
            format!("`![a]({A})`"),
            format!("`` ` ![a]({A}) ``"),
            format!("`over\n![a]({A})\nlines`"),
            format!("```\n![a]({A})\n```"),
            format!("> ```md\n> ![a]({A})\n> ```"),
            format!("- ```\n  ![a]({A})\n  ```"),
            format!("Text\n\n    ![a]({A})\n"),
            format!("\\![a]({A})"),
            format!("![a] ({A})"),
            format!("Read {A} first"),
            format!("![a]({A}"),
        ] {
            assert_eq!(swapped(&text), text);
            assert!(web_pictures(&text).is_empty(), "{text}");
        }
    }

    #[test]
    fn a_drawing_with_a_script_is_not_kept() {
        let svg = |inner: &str| {
            format!(
                "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"40\" height=\"40\">{inner}</svg>"
            )
        };
        let fine = svg("<rect width=\"5\" height=\"5\"/>");
        assert_eq!(picture_of(fine.as_bytes()).unwrap().0, "svg");
        assert!(picture_of(svg("<script>x()</script>").as_bytes()).is_none());
        assert!(picture_of(b"<html><body>Not found</body></html>").is_none());
        assert!(picture_of(b"").is_none());
    }
}
