//! The lines of a note read for slides: the note cut at its headings, and what
//! each part holds: a list, prose, pictures and the citation keys.

use super::text::{Picture, cited_keys, first_sentence, pictures_in, plain};

/// The most lines a slide's list has; the rest of a note's list stays in the notes.
const MOST_LINES: usize = 6;
/// The longest a line of a list is, in characters.
const LINE_CHARS: usize = 110;

pub(super) struct Section {
    pub level: usize,
    pub title: String,
    pub lines: Vec<String>,
}

pub(super) fn is_fence(line: &str) -> bool {
    let t = line.trim_start();
    t.starts_with("```") || t.starts_with("~~~")
}

/// `# Title`: its level and words. `#tag` is not a heading.
pub(super) fn heading(line: &str) -> Option<(usize, String)> {
    let hashes = line.bytes().take_while(|b| *b == b'#').count();
    let rest = line.get(hashes..)?;
    if !(1..=6).contains(&hashes) || !(rest.is_empty() || rest.starts_with(' ')) {
        return None;
    }
    Some((hashes, plain(rest.trim().trim_end_matches('#').trim())))
}

/// The body cut at its headings; the first section is what comes before the first.
pub(super) fn sections(body: &str) -> Vec<Section> {
    let mut out = vec![Section {
        level: 0,
        title: String::new(),
        lines: Vec::new(),
    }];
    let mut fenced = false;
    for line in body.lines() {
        if is_fence(line) {
            fenced = !fenced;
        }
        match heading(line).filter(|_| !fenced) {
            Some((level, title)) => out.push(Section {
                level,
                title,
                lines: Vec::new(),
            }),
            None => {
                if let Some(last) = out.last_mut() {
                    last.lines.push(line.to_owned());
                }
            }
        }
    }
    out
}

/// The level whose headings are slides: the shallowest, unless a single top heading stands for the note itself.
pub(super) fn slide_level(found: &[Section]) -> Option<usize> {
    let mut levels: Vec<usize> = found
        .iter()
        .filter(|s| s.level > 0)
        .map(|s| s.level)
        .collect();
    levels.sort_unstable();
    let top = *levels.first()?;
    let alone = levels.iter().filter(|l| **l == top).count() == 1;
    if top == 1 && alone && levels.len() > 1 {
        levels.iter().copied().find(|l| *l > top)
    } else {
        Some(top)
    }
}

/// A list item's depth (0, or 1 when indented), whether it is numbered, and its words, for `- x`, `* x`, `+ x`, `1. x` and `- [ ] x`.
fn list_item(line: &str) -> Option<(usize, bool, &str)> {
    let indent = line.len() - line.trim_start().len();
    let t = line.trim_start();
    let (numbered, rest) = if let Some(rest) = t.strip_prefix(['-', '*', '+']) {
        (false, rest.strip_prefix(' ')?)
    } else {
        let digits = t.bytes().take_while(u8::is_ascii_digit).count();
        let after = t.get(digits..)?;
        if digits == 0 || digits > 3 {
            return None;
        }
        let words = after
            .strip_prefix(". ")
            .or_else(|| after.strip_prefix(") "))?;
        (true, words)
    };
    let rest = rest.trim_start();
    let rest = ["[ ] ", "[x] ", "[X] "]
        .iter()
        .find_map(|b| rest.strip_prefix(b))
        .unwrap_or(rest);
    Some((usize::from(indent >= 2), numbered, rest.trim()))
}

/// The words of a quoted line without its `>` marks and a callout's header.
fn unquoted(line: &str) -> Option<&str> {
    let t = line.trim_start();
    if !t.starts_with('>') {
        return Some(line);
    }
    let inner = t.trim_start_matches(['>', ' ']);
    if inner.starts_with("[!") {
        return None;
    }
    Some(inner)
}

fn skipped(line: &str) -> bool {
    let t = line.trim();
    t.starts_with("[^") || (t.len() >= 3 && t.chars().all(|c| matches!(c, '-' | '*' | '_' | ' ')))
}

/// What a section's lines hold.
#[derive(Default)]
pub(super) struct Body {
    pub lines: Vec<String>,
    pub prose: Vec<String>,
    pub pictures: Vec<Picture>,
    pub keys: Vec<String>,
    /// The tables, each as its lines of Markdown.
    pub tables: Vec<Vec<String>>,
    /// The lines that were quoted, when nothing but a quotation was read; a callout is no quotation.
    pub quote: Vec<String>,
}

/// Whether two lines are the head of a table: cells between bars, then dashes between bars.
fn heads_table(first: &str, second: Option<&String>) -> bool {
    let is_row = |line: &str| line.trim().starts_with('|');
    is_row(first)
        && second.is_some_and(|line| {
            let line = line.trim();
            is_row(line)
                && line.contains('-')
                && line.chars().all(|c| matches!(c, '|' | '-' | ':' | ' '))
        })
}

fn escaped(line: &str) -> String {
    if line.trim_start().starts_with('#') {
        format!("\\{}", line.trim_start())
    } else if line.trim().eq_ignore_ascii_case("notes:") {
        "Notes –".to_owned()
    } else {
        line.to_owned()
    }
}

impl Body {
    pub(super) fn read(raw: &[String]) -> Body {
        let mut body = Body::default();
        let mut paragraph = String::new();
        let mut fenced = false;
        let mut in_table = false;
        let mut only_quoted = true;
        let flush = |body: &mut Body, paragraph: &mut String| {
            if !paragraph.trim().is_empty() {
                body.prose.push(escaped(paragraph.trim()));
            }
            paragraph.clear();
        };
        for (n, line) in raw.iter().enumerate() {
            in_table &= line.trim().starts_with('|');
            only_quoted &= line.trim().is_empty()
                || (line.trim_start().starts_with('>') && unquoted(line).is_some());
            if is_fence(line) {
                flush(&mut body, &mut paragraph);
                fenced = !fenced;
                body.prose.push(escaped(line));
                continue;
            }
            if fenced {
                body.prose.push(escaped(line));
                continue;
            }
            if line.trim().is_empty() {
                flush(&mut body, &mut paragraph);
                body.prose.push(String::new());
                continue;
            }
            for key in cited_keys(line) {
                if !body.keys.contains(&key) {
                    body.keys.push(key);
                }
            }
            if in_table || (!fenced && heads_table(line, raw.get(n + 1))) {
                flush(&mut body, &mut paragraph);
                if !in_table {
                    body.tables.push(Vec::new());
                }
                in_table = true;
                if let Some(table) = body.tables.last_mut() {
                    let row = plain(line);
                    // A row may leave out its last bar; the outline wants it.
                    let closed = row.ends_with('|') && !row.ends_with("\\|");
                    table.push(if closed { row } else { format!("{row} |") });
                }
                continue;
            }
            let (pictures, rest) = pictures_in(line);
            let had_picture = !pictures.is_empty();
            body.pictures.extend(pictures);
            if skipped(&rest) || (had_picture && rest.trim().is_empty()) {
                continue;
            }
            let Some(rest) = unquoted(&rest) else {
                continue;
            };
            if let Some((depth, numbered, words)) = list_item(rest) {
                flush(&mut body, &mut paragraph);
                let words = plain(words);
                if !words.is_empty() {
                    let marker = if numbered { "1." } else { "-" };
                    body.lines
                        .push(format!("{}{marker} {words}", "  ".repeat(depth)));
                }
            } else {
                let words = plain(rest);
                if !words.is_empty() {
                    paragraph.push(' ');
                    paragraph.push_str(&words);
                }
            }
        }
        flush(&mut body, &mut paragraph);
        while body.prose.last().is_some_and(String::is_empty) {
            body.prose.pop();
        }
        if only_quoted && body.lines.is_empty() {
            body.quote = body
                .prose
                .iter()
                .filter(|p| !p.is_empty())
                .cloned()
                .collect();
        }
        body
    }
}

/// The marker of a line of a list, and its words.
fn marked(line: &str) -> (&str, &str) {
    let line = line.trim_start();
    ["- ", "1. "]
        .iter()
        .find_map(|marker| Some((*marker, line.strip_prefix(marker)?)))
        .unwrap_or(("- ", line))
}

/// The first lines of a list, cut short, and the ones that are not on the slide as they were written.
pub(super) fn fitted(lines: &[String]) -> (Vec<String>, Vec<String>) {
    let mut shown = Vec::new();
    let mut spare = Vec::new();
    for line in lines {
        let (marker, words) = marked(line);
        if shown.len() == MOST_LINES {
            spare.push(words.to_owned());
            continue;
        }
        let indent = line.len() - line.trim_start().len();
        let short = first_sentence(words, LINE_CHARS);
        if short != words {
            spare.push(words.to_owned());
        }
        shown.push(format!("{}{marker}{short}", " ".repeat(indent)));
    }
    (shown, spare)
}

pub(super) fn joined(paragraphs: &[String]) -> String {
    let mut text = paragraphs.join("\n");
    while text.contains("\n\n\n") {
        text = text.replace("\n\n\n", "\n\n");
    }
    text.trim().to_owned()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn read(text: &str) -> Body {
        let lines: Vec<String> = text.lines().map(str::to_owned).collect();
        Body::read(&lines)
    }

    #[test]
    fn numbers_tables_and_quotations_are_kept_for_the_slide() {
        let body = read(
            "Before.\n\n1. Cut\n2) Weld\n   - thin\n\n| a | b |\n|---|---|\n| 1 | 2\n\nAfter.",
        );
        assert_eq!(body.lines, ["1. Cut", "1. Weld", "  - thin"]);
        assert_eq!(body.tables, [["| a | b |", "|---|---|", "| 1 | 2 |"]]);
        assert_eq!(joined(&body.prose), "Before.\n\nAfter.");
        assert!(body.quote.is_empty());
        assert_eq!(read("> Less is more.").quote, ["Less is more."]);
        assert!(read("> [!tip]\n> Less is more.").quote.is_empty());
        assert!(read("> Less is more.\n\nHe said.").quote.is_empty());
        // Bars that make no table are words.
        assert_eq!(read("| a | b |").prose, ["| a | b |"]);
    }

    #[test]
    fn what_is_cut_from_a_line_is_kept_for_the_notes() {
        let long = format!("1. Short. {}", "Then more words ".repeat(12).trim());
        let (shown, spare) = fitted(&[long.clone(), "- b".to_owned()]);
        assert_eq!(shown, ["1. Short.", "- b"]);
        assert_eq!(spare, [long.trim_start_matches("1. ")]);
    }
}
