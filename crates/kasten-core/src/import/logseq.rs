//! A Logseq graph, read for `pages`: `journals/` as journal days, `pages/`
//! with its `___` folders as a page tree, each outline as a page that reads
//! as text (`outline`). Pages without a word on them are left out.

use std::collections::HashMap;
use std::fs;
use std::path::Path;

use serde_json::Value;

use super::days::parse_day;
use super::folder::attachment;
use super::load::Loaded;
use super::logseq_text::{Raw, org_blocks, read};
use super::markdown::percent_decode;
use super::mend::link_words;
use super::outline::{Block, heading};
use super::outline_text::{
    Inline, Ref, as_props, finished, state, tag_of, todo_line, value_bullets,
};
use super::plan::{Board, Gathered, Note, last_part, parent_folder};
use super::warnings::{Warn, Warnings};
use crate::frontmatter::{set_key, split};
use crate::note::content_hash;

/// Properties by which Logseq keeps its own state, not something a person wrote.
const OWN: [&str; 13] = [
    "id",
    "collapsed",
    "filters",
    "background-color",
    "heading",
    "logseq.order-list-type",
    "created-at",
    "updated-at",
    "ls-type",
    "hl-type",
    "hl-color",
    "hl-stamp",
    "hl-page",
];

/// How the page of a PDF's highlights is named: `hls__<the PDF's name>`.
const HIGHLIGHTS: &str = "hls__";

/// What the graph's `config.edn` says about where and how days are kept.
struct Config {
    journals: String,
    pages: String,
    /// How a day's file is named, and how a link names a day.
    file: String,
    title: String,
}

impl Config {
    fn read(root: &Path) -> Config {
        let text = fs::read_to_string(root.join("logseq/config.edn")).unwrap_or_default();
        let value = |key: &str, default: &str| {
            text.lines()
                .filter(|l| !l.trim_start().starts_with(';'))
                .find_map(|l| {
                    let after = &l[l.find(key)? + key.len()..];
                    let quoted = after.trim_start().strip_prefix('"')?;
                    Some(quoted.split_once('"')?.0.to_owned())
                })
                .unwrap_or_else(|| default.to_owned())
        };
        Config {
            journals: value(":journals-directory", "journals"),
            pages: value(":pages-directory", "pages"),
            file: moment_format(&value(":journal/file-name-format", "yyyy_MM_dd")),
            title: moment_format(&value(":journal/page-title-format", "MMM do, yyyy")),
        }
    }
}

/// Logseq's date letters (`MMM do, yyyy`) as moment.js writes them.
fn moment_format(format: &str) -> String {
    let mut out = String::new();
    let mut rest = format;
    'next: while let Some(c) = rest.chars().next() {
        for (ours, theirs) in [
            ("yyyy", "YYYY"),
            ("dd", "DD"),
            ("do", "Do"),
            ("d", "D"),
            ("EEEE", "dddd"),
            ("EEE", "ddd"),
            ("EE", "ddd"),
            ("E", "ddd"),
        ] {
            if let Some(after) = rest.strip_prefix(ours) {
                out.push_str(theirs);
                rest = after;
                continue 'next;
            }
        }
        out.push(c);
        rest = &rest[c.len_utf8()..];
    }
    out
}

/// A page's name from its file's: `Projects___Garden%3F` → `Projects/Garden?`.
fn page_name(stem: &str) -> String {
    stem.split("___")
        .map(percent_decode)
        .collect::<Vec<_>>()
        .join("/")
}

struct Page {
    note: Note,
    blocks: Vec<Raw>,
}

pub(crate) fn gather(root: &Path, loaded: Vec<Loaded>, warnings: &mut Warnings) -> Gathered {
    let config = Config::read(root);
    let days = [
        config.title.clone(),
        config.file.clone(),
        "YYYY-MM-DD".to_owned(),
    ];
    let mut out = Gathered::default();
    let mut pages: Vec<Page> = Vec::new();
    for Loaded { file, text } in loaded {
        let ext = file.ext();
        if file.rel.starts_with("logseq/") {
            warnings.add(Warn::AppData, "logseq/");
            continue;
        }
        let Some(text) = text else {
            if ext == "edn" && !file.rel.starts_with("whiteboards/") {
                warnings.add(Warn::AppData, &file.rel);
                continue;
            }
            if matches!(ext.as_str(), "edn" | "org" | "excalidraw") {
                warnings.add(Warn::OtherFormats, &file.rel);
            }
            out.files.push(attachment(&file));
            continue;
        };
        if ext == "canvas" {
            out.boards.push(Board {
                rel: file.rel,
                text,
            });
            continue;
        }
        let stem = file.stem();
        let day = file
            .rel
            .strip_prefix(&config.journals)
            .is_some_and(|rest| rest.starts_with('/'))
            .then(|| days.iter().find_map(|format| parse_day(format, stem)))
            .flatten();
        let within = file
            .rel
            .strip_prefix(&config.pages)
            .and_then(|r| r.strip_prefix('/'))
            .unwrap_or(&file.rel);
        let place = match (&day, parent_folder(within)) {
            (Some(day), _) => day.clone(),
            (None, "") => page_name(stem),
            (None, folder) => format!("{folder}/{}", page_name(stem)),
        };
        let parts = split(&text);
        let (props, blocks) = read(parts.body);
        if !blocks.iter().any(Raw::has_words) && props.is_empty() && parts.prefix.is_empty() {
            warnings.add(Warn::EmptyPages, place);
            continue;
        }
        let mut note = Note {
            place,
            folder: file.folder().to_owned(),
            text: parts.prefix.to_owned(),
            day,
            hash: content_hash(&text),
            updated: file.modified,
            key: file.rel,
            ..Note::default()
        };
        if let Some(pdf) = note.place.strip_prefix(HIGHLIGHTS) {
            let place = format!("Highlights of {pdf}");
            note.aliases.push(std::mem::replace(&mut note.place, place));
        }
        let linked = own_page(&mut note, &props);
        let blocks = linked.into_iter().chain(blocks).collect();
        pages.push(Page { note, blocks });
    }
    let mut refs = HashMap::new();
    for page in &pages {
        for block in &page.blocks {
            find_ids(block, &page.note.place, true, &mut refs);
        }
    }
    for Page { mut note, blocks } in pages {
        let key = note.key.clone();
        let mut inline = Inline {
            source: &key,
            days: &days,
            refs: &refs,
            warnings,
            tags: Vec::new(),
        };
        for value in note.props.values_mut() {
            let values = match value {
                Value::Array(values) => values.as_mut_slice(),
                one => std::slice::from_mut(one),
            };
            for value in values {
                if let Some(text) = value.as_str() {
                    *value = inline.text(text).into();
                }
            }
        }
        let blocks: Vec<Block> = blocks.into_iter().map(|b| block(b, &mut inline)).collect();
        note.tags.append(&mut inline.tags);
        if !note.props.is_empty() {
            inline.warnings.add(Warn::Properties, &key);
        }
        out.notes.push(finished(note, &blocks, warnings));
    }
    out
}

/// The page's properties: those KastenFlow has a place for, and the rest as
/// `props`. One that links a file is given back as a bullet, since only the
/// page's text can hold such a link.
fn own_page(note: &mut Note, props: &[(String, String)]) -> Option<Raw> {
    let mut linked = Raw::default();
    let millis = |text: &str| text.parse::<u64>().ok();
    let mut rest: Vec<(String, String)> = Vec::new();
    for (key, value) in props {
        match key.to_lowercase().as_str() {
            "title" if note.day.is_none() && !value.is_empty() => {
                note.aliases.push(note.place.clone());
                note.place = value.trim_matches('/').to_owned();
            }
            "tags" => note
                .tags
                .extend(value.split(',').map(tag_of).filter(|t| !t.is_empty())),
            "alias" => {
                let names = value.split(',').map(|name| {
                    let name = name.trim().trim_start_matches('#');
                    name.trim_start_matches("[[").trim_end_matches("]]")
                });
                note.aliases
                    .extend(names.filter(|n| !n.is_empty()).map(str::to_owned));
                rest.push((key.clone(), value.clone()));
            }
            "icon" if !value.is_ascii() && value.chars().count() <= 8 => {
                note.text = set_key(&note.text, "icon", Some(value), "\n");
            }
            "created-at" => note.created = millis(value),
            "updated-at" => note.updated = millis(value).or(note.updated),
            own if OWN.contains(&own) => {}
            _ if value.is_empty() => {}
            _ if value.contains("](../") => linked.lines.push(format!("{key}: {value}")),
            _ => rest.push((key.clone(), value.clone())),
        }
    }
    note.props = as_props(&rest);
    (!linked.lines.is_empty()).then_some(linked)
}

/// Every bullet with an id, and what a link to it shows.
fn find_ids(raw: &Raw, place: &str, outer: bool, refs: &mut HashMap<String, Ref>) {
    let first = raw.lines.first().map_or("", String::as_str);
    let level = heading_level(raw);
    if let Some(id) = raw.prop("id") {
        let (_, words, _) = state_of(heading(first).map_or(first, |(_, words)| words));
        let plain = !words.contains(['[', '(', '{', '`', '*']);
        let shown = shown_words(words);
        refs.insert(
            id.to_owned(),
            Ref {
                place: place.to_owned(),
                heading: (outer && plain && level.is_some()).then(|| words.trim().to_owned()),
                words: if shown.is_empty() {
                    last_part(place).to_owned()
                } else {
                    shown
                },
            },
        );
    }
    for child in &raw.children {
        find_ids(child, place, outer && level.is_some(), refs);
    }
}

/// A bullet's words for a link, without what only its page can show.
pub(super) fn shown_words(words: &str) -> String {
    link_words(
        &words
            .replace("((", "")
            .replace("))", "")
            .replace(['{', '}'], ""),
    )
}

fn heading_level(raw: &Raw) -> Option<usize> {
    let first = raw.lines.first().map_or("", String::as_str);
    heading(first).map(|(level, _)| level).or_else(|| {
        let given = raw.prop("heading")?;
        match given.parse::<usize>() {
            Ok(level) if (1..=6).contains(&level) => Some(level),
            _ => (given == "true").then_some(2),
        }
    })
}

/// A bullet's to-do word, its other words, and its priority.
#[allow(clippy::type_complexity)]
fn state_of(first: &str) -> (Option<(&'static str, &'static str)>, &str, Option<char>) {
    let (word, rest) = first.split_once(' ').unwrap_or((first, ""));
    let (state, rest) = match state(word) {
        Some(state) => (Some(state), rest.trim_start()),
        None => (None, first),
    };
    let priority = rest
        .strip_prefix("[#")
        .and_then(|r| r.split_once(']'))
        .filter(|(p, _)| p.len() == 1);
    match priority {
        Some((p, rest)) => (state, rest.trim_start(), p.chars().next()),
        None => (state, rest, None),
    }
}

/// The picture Logseq took of a part of a PDF: `assets/<pdf>/<page>_<id>_<stamp>.png`.
fn clipping(raw: &Raw, source: &str) -> Option<String> {
    if raw.prop("hl-type") != Some("area") {
        return None;
    }
    let pdf = last_part(source).strip_prefix(HIGHLIGHTS)?;
    let pdf = pdf.rsplit_once('.').map_or(pdf, |(stem, _)| stem);
    let (page, id, at) = (raw.prop("hl-page")?, raw.prop("id")?, raw.prop("hl-stamp")?);
    Some(format!("![](../assets/{pdf}/{page}_{id}_{at}.png)"))
}

/// A bullet as a block of the page.
fn block(raw: Raw, inline: &mut Inline) -> Block {
    let source = inline.source.to_owned();
    let level = heading_level(&raw);
    let numbered = raw
        .prop("logseq.order-list-type")
        .is_some_and(|t| t == "number");
    if raw.logged {
        inline.warnings.add(Warn::TimeLogs, &source);
    }
    let lines = clipping(&raw, &source).unwrap_or_else(|| raw.lines.join("\n"));
    let (text, queries) = org_blocks(&lines);
    inline.warnings.add_many(Warn::Queries, &source, queries);
    let mut text = if text.starts_with("```") || text.starts_with("~~~") {
        inline.text(&text)
    } else {
        first_line(&raw, &text, level, inline)
    };
    // A PDF's highlight says which page it is on.
    if let Some(page) = raw.prop("hl-page").filter(|_| !text.is_empty()) {
        text.push_str(&format!(" (page {page})"));
    }
    let props: Vec<(String, String)> = raw
        .props
        .iter()
        .filter(|(key, _)| !OWN.contains(&key.to_lowercase().as_str()))
        .map(|(key, value)| (key.clone(), inline.text(value)))
        .collect();
    if !props.is_empty() {
        inline.warnings.add(Warn::Properties, &source);
    }
    let mut children = value_bullets(&props);
    children.extend(raw.children.into_iter().map(|child| block(child, inline)));
    Block {
        text,
        numbered,
        children,
    }
}

/// A bullet's text, its first line with its box, its days or its heading mark.
fn first_line(raw: &Raw, text: &str, level: Option<usize>, inline: &mut Inline) -> String {
    let source = inline.source.to_owned();
    let (first, rest) = text.split_once('\n').unwrap_or((text, ""));
    let words = heading(first).map_or(first, |(_, words)| words);
    let (state, words, priority) = state_of(words);
    let words = inline.text(words);
    let mut line = todo_line(state, &words, priority, &raw.when);
    match (state, level) {
        (Some(_), _) => inline.warnings.add(Warn::TodoStates, &source),
        (None, Some(level)) => line = format!("{} {line}", "#".repeat(level)),
        _ => {}
    }
    if raw.when.scheduled.is_some() || raw.when.deadline.is_some() {
        inline.warnings.add(Warn::TodoDates, &source);
    }
    if rest.is_empty() {
        line
    } else {
        format!("{line}\n{}", inline.text(rest))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_names_and_formats() {
        assert_eq!(moment_format("MMM do, yyyy"), "MMM Do, YYYY");
        assert_eq!(moment_format("EEEE, dd.MM.yyyy"), "dddd, DD.MM.YYYY");
        assert_eq!(page_name("Projects___Garden%3F"), "Projects/Garden?");
        assert_eq!(page_name("a%2Fb"), "a/b");
    }

    #[test]
    fn reads_a_bullets_state() {
        assert_eq!(
            state_of("DOING [#A] Paint"),
            (Some(("[ ] ", "Doing: ")), "Paint", Some('A'))
        );
        assert_eq!(state_of("TODOS are fun"), (None, "TODOS are fun", None));
        assert_eq!(state_of("DONE"), (Some(("[x] ", "")), "", None));
    }
}
