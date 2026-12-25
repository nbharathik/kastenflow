//! Footnotes (`[^1]` and `[^1]: …`) and link definitions (`[site]: https://…`)
//! when text goes to another page: a definition it needs that stays behind is
//! copied along, and a label the other page uses for something else gets
//! another name.

use std::collections::{HashMap, HashSet};
use std::ops::Range;

use super::plain::without_code;

/// A label in brackets.
struct Label {
    /// Its words, without the brackets (a footnote's with its `^`).
    at: Range<usize>,
    key: String,
    /// It begins a definition.
    defines: bool,
}

/// Labels are the same whatever their case and blanks.
fn key_of(label: &str) -> String {
    label
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .to_lowercase()
}

/// Every pair of brackets on one line that could name a definition.
fn labels(text: &str) -> Vec<Label> {
    let plain = without_code(text);
    let bytes = plain.as_bytes();
    let mut out = Vec::new();
    let mut open: Option<usize> = None;
    for (i, b) in bytes.iter().enumerate() {
        match b {
            b'\n' => open = None,
            b'[' if i == 0 || bytes[i - 1] != b'\\' => open = Some(i + 1),
            b']' => {
                let Some(start) = open.take() else { continue };
                let wiki =
                    start >= 2 && bytes[start - 2] == b'[' && bytes.get(i + 1) == Some(&b']');
                let words = &text[start..i];
                if wiki || matches!(words.trim(), "" | "^" | "x" | "X") {
                    continue;
                }
                let line = plain[..start - 1].rfind('\n').map_or(0, |n| n + 1);
                let lead = &plain[line..start - 1];
                out.push(Label {
                    at: start..i,
                    key: key_of(words),
                    defines: lead.len() <= 3
                        && lead.bytes().all(|b| b == b' ')
                        && bytes.get(i + 1) == Some(&b':'),
                });
            }
            _ => {}
        }
    }
    out
}

/// The definitions in `text`: each label, and the lines that define it.
fn definitions(text: &str) -> Vec<(String, Range<usize>)> {
    let found: Vec<Label> = labels(text).into_iter().filter(|l| l.defines).collect();
    let line_of = |at: usize| text[..at].rfind('\n').map_or(0, |n| n + 1);
    let starts: Vec<usize> = found.iter().map(|l| line_of(l.at.start)).collect();
    found
        .iter()
        .zip(&starts)
        .map(|(label, &start)| {
            let end = if label.key.starts_with('^') {
                footnote_end(text, start, &starts)
            } else {
                start + first_line(&text[start..]).len()
            };
            (label.key.clone(), start..end)
        })
        .collect()
}

fn first_line(text: &str) -> &str {
    text.lines().next().unwrap_or("")
}

/// A footnote runs on over the lines right under it, and over indented ones
/// after a blank line.
fn footnote_end(text: &str, start: usize, starts: &[usize]) -> usize {
    let mut end = start;
    let mut at = start;
    let mut blank = false;
    for raw in text[start..].split_inclusive('\n') {
        let line = raw.trim_end_matches(['\n', '\r']);
        let indented = line.starts_with("    ") || line.starts_with('\t');
        if at > start && (starts.contains(&at) || (blank && !line.trim().is_empty() && !indented)) {
            break;
        }
        blank = line.trim().is_empty();
        if !blank {
            end = at + line.len();
        }
        at += raw.len();
    }
    end
}

/// The definitions in `there` that `text` needs and has not got, as lines to
/// put at its end; empty when it needs none.
pub(crate) fn missing(text: &str, there: &str, eol: &str) -> String {
    let defined = definitions(there);
    let mut out = String::new();
    if defined.is_empty() {
        return out;
    }
    let mut has: HashSet<String> = definitions(text).into_iter().map(|(key, _)| key).collect();
    let mut wanted: Vec<Label> = labels(text);
    while !wanted.is_empty() {
        let mut added = String::new();
        for key in std::mem::take(&mut wanted).into_iter().map(|l| l.key) {
            if has.contains(&key) {
                continue;
            }
            if let Some((_, at)) = defined.iter().find(|(name, _)| *name == key) {
                added.push_str(&there[at.clone()]);
                added.push_str(eol);
                if there[at.clone()].contains('\n') {
                    added.push_str(eol);
                }
                has.insert(key);
            }
        }
        // A footnote can use another one.
        wanted = labels(&added);
        out.push_str(&added);
    }
    if out.is_empty() {
        return out;
    }
    format!("{}{eol}", out.trim_end())
}

/// `text` with the definitions it needs from `there` at its end.
pub(crate) fn with_missing(text: &str, there: &str, eol: &str) -> String {
    let more = missing(text, there, eol);
    if more.is_empty() {
        return text.to_owned();
    }
    format!("{}{eol}{eol}{more}", text.trim_end_matches(['\n', '\r']))
}

/// `text`, about to go on a page that reads `there`, with each label that
/// means something else on that page given another name.
pub(crate) fn apart(text: &str, there: &str) -> String {
    let same = |a: &str, b: &str| a.replace("\r\n", "\n").trim() == b.replace("\r\n", "\n").trim();
    let mut others: HashMap<String, &str> = HashMap::new();
    for (key, at) in definitions(there) {
        others.entry(key).or_insert(&there[at]);
    }
    let own = definitions(text);
    let mut used: HashSet<String> = others.keys().cloned().collect();
    used.extend(own.iter().map(|(key, _)| key.clone()));
    let mut suffix: HashMap<&str, usize> = HashMap::new();
    for (key, at) in &own {
        let clashes = others
            .get(key)
            .is_some_and(|other| !same(other, &text[at.clone()]));
        if clashes && !suffix.contains_key(key.as_str()) {
            let n = (2..)
                .find(|n| !used.contains(&format!("{key}-{n}")))
                .unwrap_or(2);
            used.insert(format!("{key}-{n}"));
            suffix.insert(key, n);
        }
    }
    let mut out = String::with_capacity(text.len() + 8);
    let mut last = 0;
    let bytes = text.as_bytes();
    for label in labels(text) {
        let Some(n) = suffix.get(label.key.as_str()) else {
            continue;
        };
        let (start, end) = (label.at.start, label.at.end);
        let words = &text[start..end];
        let next = bytes.get(end + 1);
        let plain = label.defines || label.key.starts_with('^');
        let after_text = start >= 2 && bytes[start - 2] == b']';
        // `[label](address)` and `[label][other]` only show the words.
        let empty = text[end + 1..].starts_with("[]");
        if !plain && !after_text && (next == Some(&b'(') || (next == Some(&b'[') && !empty)) {
            continue;
        }
        out.push_str(&text[last..start]);
        if plain || after_text {
            out.push_str(&format!("{words}-{n}"));
            last = end;
        } else {
            // What is shown stays what it was.
            out.push_str(&format!("{words}][{words}-{n}]"));
            last = end + 1 + if empty { 2 } else { 0 };
        }
    }
    out.push_str(&text[last..]);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn definitions_that_stay_behind_are_copied_once() {
        let there = "[^1]: One [^b]\nmore\n\n    and more\n\nText.\n\n[^b]: Bee\n[Site]: https://x.org\n[^c]: Sea\n";
        assert_eq!(
            missing("a[^1] and [site], [the][SITE] `[^c]` [^1]\n", there, "\n"),
            "[^1]: One [^b]\nmore\n\n    and more\n\n[Site]: https://x.org\n[^b]: Bee\n"
        );
        assert_eq!(missing("a[^1]\n\n[^1]: own\n", there, "\n"), "");
        assert_eq!(missing("[[site]] - [x] y\n", there, "\n"), "");
    }

    #[test]
    fn a_label_that_means_something_else_there_gets_another_name() {
        let there = "[^1]: Theirs\n[s]: https://theirs\n[same]: https://same\n[^1-2]: x\n";
        let text = "a[^1] [s] [s][] [t][s] [s](u) [same]\n\n[^1]: Ours\n[s]: https://ours\n[same]: https://same\n";
        assert_eq!(
            apart(text, there),
            "a[^1-3] [s][s-2] [s][s-2] [t][s-2] [s](u) [same]\n\n[^1-3]: Ours\n[s-2]: https://ours\n[same]: https://same\n"
        );
        assert_eq!(apart(text, "nothing"), text);
    }
}
