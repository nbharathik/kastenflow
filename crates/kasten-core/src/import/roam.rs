//! A Roam export (JSON), read for `pages`: a list of pages, each with a tree
//! of blocks. Its daily notes become journal days; pictures stay where Roam
//! keeps them, since the export only links them.

use std::collections::HashMap;

use serde_json::Value;

use super::days::parse_day;
use super::folder::attachment;
use super::load::Loaded;
use super::logseq::shown_words;
use super::markdown::{Link, rewrite_links};
use super::outline::{Block, heading};
use super::outline_text::{Inline, Ref, as_props, finished, property, state, todo_line};
use super::plan::{Gathered, Note};
use super::prose::{map_lines, next_mark};
use super::warnings::{Warn, Warnings};
use crate::error::{Error, Result};
use crate::frontmatter::set_key;
use crate::note::content_hash;

const DAY: &str = "MMMM Do, YYYY";

fn text<'a>(value: &'a Value, key: &str) -> &'a str {
    value.get(key).and_then(Value::as_str).unwrap_or("")
}

fn children(value: &Value) -> &[Value] {
    value
        .get("children")
        .and_then(Value::as_array)
        .map_or(&[], Vec::as_slice)
}

/// Whether a block, or anything under it, has words.
fn has_words(block: &Value) -> bool {
    !text(block, "string").trim().is_empty() || children(block).iter().any(has_words)
}

/// A name a page can have in the page tree, where a slash means a folder.
pub(super) fn flat(title: &str) -> String {
    title.replace('/', "-")
}

pub(crate) fn gather(loaded: Vec<Loaded>, warnings: &mut Warnings) -> Result<Gathered> {
    let mut out = Gathered::default();
    let mut pages: Vec<(String, Value)> = Vec::new();
    for Loaded { file, text } in loaded {
        let Some(text) = text else {
            out.files.push(attachment(&file));
            continue;
        };
        let list: Vec<Value> = serde_json::from_str(text.trim_start_matches('\u{feff}'))
            .map_err(|e| Error::Invalid(format!("{} is not a Roam export: {e}", file.rel)))?;
        pages.extend(list.into_iter().map(|page| (file.rel.clone(), page)));
    }
    let days = [DAY.to_owned(), "YYYY-MM-DD".to_owned()];
    let mut refs = HashMap::new();
    let place_of = |page: &Value| {
        let title = text(page, "title").trim();
        parse_day(DAY, title).unwrap_or_else(|| flat(title))
    };
    for (_, page) in &pages {
        for block in children(page) {
            find_uids(block, &place_of(page), true, &mut refs);
        }
    }
    let mut keys: HashMap<String, usize> = HashMap::new();
    for (_, page) in &pages {
        let title = text(page, "title").trim();
        if title.is_empty() && !has_words(page) {
            continue;
        }
        if !children(page).iter().any(has_words) {
            warnings.add(Warn::EmptyPages, title);
            continue;
        }
        let day = parse_day(DAY, title);
        let count = keys.entry(title.to_owned()).or_default();
        *count += 1;
        let mut note = Note {
            key: if *count == 1 {
                title.to_owned()
            } else {
                format!("{title} ({count})")
            },
            place: place_of(page),
            hash: content_hash(&page.to_string()),
            created: millis(page, "create-time"),
            updated: millis(page, "edit-time"),
            ..Note::default()
        };
        if day.is_none() && title.contains('/') {
            note.text = set_key("", "title", Some(title), "\n");
            note.aliases.push(title.to_owned());
        }
        note.day = day;
        let key = note.key.clone();
        let mut inline = Inline {
            source: &key,
            days: &days,
            refs: &refs,
            warnings,
            tags: Vec::new(),
        };
        // Values at the very top of a page say something of the page.
        let mut props = Vec::new();
        let mut blocks = children(page);
        while let [first, rest @ ..] = blocks
            && children(first).is_empty()
            && let Some((name, value)) = property(text(first, "string"))
        {
            props.push((name.to_owned(), inline.text(value)));
            blocks = rest;
        }
        if !props.is_empty() {
            inline.warnings.add(Warn::Properties, &key);
        }
        note.props = as_props(&props);
        let numbered = text(page, "view-type") == "numbered";
        let blocks: Vec<Block> = blocks
            .iter()
            .map(|b| block(b, numbered, &mut inline))
            .collect();
        note.tags = inline.tags;
        out.notes.push(finished(note, &blocks, warnings));
    }
    Ok(out)
}

fn millis(value: &Value, key: &str) -> Option<u64> {
    value.get(key).and_then(Value::as_u64)
}

fn level(block: &Value) -> Option<usize> {
    let level = block.get("heading").and_then(Value::as_u64)?;
    (1..=6).contains(&level).then_some(level as usize)
}

fn find_uids(block: &Value, place: &str, outer: bool, refs: &mut HashMap<String, Ref>) {
    let level = level(block);
    let words = without_state(text(block, "string")).1;
    let plain = !words.contains(['[', '(', '{', '`', '*', '_', '\n']);
    let shown = shown_words(words.lines().next().unwrap_or(""));
    refs.insert(
        text(block, "uid").to_owned(),
        Ref {
            place: place.to_owned(),
            words: if shown.is_empty() {
                place.to_owned()
            } else {
                shown
            },
            heading: (outer && plain && level.is_some()).then(|| words.trim().to_owned()),
        },
    );
    for child in children(block) {
        find_uids(child, place, outer && level.is_some(), refs);
    }
}

/// `{{[[TODO]]}} Call` as `TODO` and `Call`.
fn without_state(string: &str) -> (Option<&'static str>, &str) {
    for (mark, word) in [
        ("{{[[TODO]]}}", "TODO"),
        ("{{TODO}}", "TODO"),
        ("{{[[DONE]]}}", "DONE"),
        ("{{DONE}}", "DONE"),
    ] {
        if let Some(rest) = string.trim_start().strip_prefix(mark) {
            return (Some(word), rest.trim_start());
        }
    }
    (None, string)
}

/// Roam's Markdown as everyone's: `__so__` for italics, and a code block's
/// last fence on a line of its own.
fn common(string: &str) -> String {
    let mut text = string.to_owned();
    if let Some(open) = text.find("```")
        && let Some(close) = text[open + 3..].find("```").map(|at| at + open + 3)
        && text[open..close].contains('\n')
    {
        if !text[close + 3..].is_empty() && !text[close + 3..].starts_with('\n') {
            text.insert(close + 3, '\n');
        }
        if !text[..close].ends_with('\n') {
            text.insert(close, '\n');
        }
        if open > 0 && !text[..open].ends_with('\n') {
            text.insert(open, '\n');
        }
    }
    map_lines(&text, italics)
}

/// `__so__` as `*so*`: only a pair at the edges of words, so a name such as
/// `a__b__c` stays as it is.
fn italics(line: &str, kept: &[(usize, usize)]) -> String {
    let mut out = String::with_capacity(line.len());
    let mut from = 0;
    while let Some(start) = next_mark(line, "__", from, kept) {
        let words = start + 2;
        let word = |c: char| c.is_alphanumeric() || c == '_';
        let end = next_mark(line, "__", words, kept).filter(|&end| {
            let inner = &line[words..end];
            !inner.is_empty()
                && inner.trim() == inner
                && !inner.starts_with('_')
                && !line[..start].ends_with(word)
                && !line[end + 2..].starts_with(word)
        });
        match end {
            Some(end) => {
                out.push_str(&format!("{}*{}*", &line[from..start], &line[words..end]));
                from = end + 2;
            }
            None => {
                out.push_str(&line[from..words]);
                from = words;
            }
        }
    }
    out + &line[from..]
}

fn block(value: &Value, numbered: bool, inline: &mut Inline) -> Block {
    let source = inline.source.to_owned();
    let (word, words) = without_state(text(value, "string"));
    let words = common(words);
    let mut remote = 0;
    rewrite_links(&words, |link| {
        if let Link::Markdown { destination, .. } = link {
            remote += usize::from(destination.contains("firebasestorage.googleapis.com"));
        }
        None
    });
    inline.warnings.add_many(Warn::RemoteFiles, &source, remote);
    let mut line = inline.text(&words);
    if let Some((name, value)) = property(&line).filter(|_| !line.contains('\n')) {
        inline.warnings.add(Warn::Properties, &source);
        line = format!("{name}: {value}").trim().to_owned();
    }
    if let Some(word) = word {
        inline.warnings.add(Warn::TodoStates, &source);
        let (first, rest) = line.split_once('\n').unwrap_or((&line, ""));
        let first = todo_line(state(word), first, None, &Default::default());
        line = format!("{first}\n{rest}").trim_end().to_owned();
    } else if let Some(level) = level(value).filter(|_| heading(&line).is_none()) {
        line = format!("{} {line}", "#".repeat(level));
    }
    let list = text(value, "view-type") == "numbered";
    Block {
        text: line,
        numbered,
        children: children(value)
            .iter()
            .map(|child| block(child, list, inline))
            .collect(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn writes_roams_markdown_as_everyones() {
        assert_eq!(common("__so__ and `__x__`"), "*so* and `__x__`");
        for same in [
            "https://example.com/__init__.py and a__b__c",
            "[f](https://example.com/a__b__c)",
            "$x__a__ y$",
            "__ so __",
        ] {
            assert_eq!(common(same), same);
        }
        assert_eq!(
            common("(__see `x__y` at https://example.com/a__b__)"),
            "(*see `x__y` at https://example.com/a__b*)"
        );
        assert_eq!(
            common("```javascript\nlet a = 1;```"),
            "```javascript\nlet a = 1;\n```"
        );
        assert_eq!(common("Run ```ls``` now"), "Run ```ls``` now");
    }
}
