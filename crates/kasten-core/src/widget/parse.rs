//! Reading a widget's lines (docs/widgets.md). Reading never fails and keeps
//! every byte: what is not known stays a line of the text, and a note says so.
//! The rules in detail stand with the shared examples (fixtures/README.md).

use std::collections::HashSet;
use std::ops::Range;

use serde::Serialize;

use super::parts::{info, nearest, table};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Level {
    /// It cannot be drawn (or, from `check`, may not be written).
    Refuse,
    /// Drawn without it.
    Note,
}

/// Something wrong with a widget, said so that it can be put right.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Problem {
    pub level: Level,
    pub text: String,
    /// The line of the block, from 0.
    pub line: usize,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Setting {
    /// The name in small letters.
    pub key: String,
    /// The rest of the line, without the spaces round it.
    pub value: String,
    pub line: usize,
    /// Where the value stands in the text.
    #[serde(skip)]
    pub(super) at: Range<usize>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Part {
    /// The kind in small letters, whether it is known or not.
    pub kind: String,
    pub title: String,
    pub settings: Vec<Setting>,
    pub parts: Vec<Part>,
    pub line: usize,
    /// Where the title stands in the text, and where the kind ends.
    #[serde(skip)]
    pub(super) title_at: Range<usize>,
    #[serde(skip)]
    pub(super) kind_end: usize,
}

impl Part {
    /// The first value of a setting, when it is there and says something.
    pub fn one(&self, key: &str) -> Option<&str> {
        self.settings
            .iter()
            .find(|s| s.key == key)
            .map(|s| s.value.as_str())
            .filter(|v| !v.is_empty())
    }

    /// Every line of a setting.
    pub fn all<'a>(&'a self, key: &'a str) -> impl Iterator<Item = &'a Setting> {
        self.settings.iter().filter(move |s| s.key == key)
    }

    /// The part a path leads to: the number of each child from 0.
    pub fn at(&self, path: &[usize]) -> Option<&Part> {
        path.iter().try_fold(self, |part, &n| part.parts.get(n))
    }

    /// The part and all it holds, from the top.
    pub fn every(&self) -> Vec<&Part> {
        let mut all = Vec::new();
        let mut next = vec![self];
        while let Some(part) = next.pop() {
            all.push(part);
            next.extend(part.parts.iter().rev());
        }
        all
    }
}

/// A line's bytes: its content without the line end, and all of it.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) struct Line {
    pub start: usize,
    pub content_end: usize,
    pub end: usize,
}

/// A widget as it was read: its lines, and the parts they make.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Widget {
    pub(super) source: String,
    pub(super) lines: Vec<Line>,
    /// The first part, or None when nothing can be drawn.
    pub part: Option<Part>,
    pub problems: Vec<Problem>,
}

fn lines_of(source: &str) -> Vec<Line> {
    let mut start = 0;
    source
        .split_inclusive('\n')
        .map(|line| {
            let content = line.strip_suffix('\n').unwrap_or(line);
            let content = content.strip_suffix('\r').unwrap_or(content);
            let at = Line {
                start,
                content_end: start + content.len(),
                end: start + line.len(),
            };
            start = at.end;
            at
        })
        .collect()
}

/// The bytes of `range` without the spaces round them. Nothing but spaces is
/// an empty range at its end.
fn trimmed(source: &str, range: Range<usize>) -> Range<usize> {
    let text = &source[range.clone()];
    let start = range.end - text.trim_start().len();
    start..start + source[start..range.end].trim_end().len()
}

/// How far in a line begins; a tab counts as two spaces.
fn indent_of(line: &str) -> usize {
    line.chars()
        .map_while(|c| match c {
            ' ' => Some(1),
            '\t' => Some(2),
            _ => None,
        })
        .sum()
}

/// A part while its lines are read, with the part it stands in and its dash.
struct Open {
    part: Part,
    parent: usize,
    dash: Option<usize>,
}

fn part_at(source: &str, range: Range<usize>, line: usize) -> Part {
    let all = trimmed(source, range);
    let colon = source[all.clone()].find(':').map(|n| all.start + n);
    let kind = trimmed(source, all.start..colon.unwrap_or(all.end));
    let title_at = colon.map_or(kind.end..kind.end, |c| trimmed(source, c + 1..all.end));
    Part {
        kind: source[kind.clone()].to_lowercase(),
        title: source[title_at.clone()].to_owned(),
        settings: Vec::new(),
        parts: Vec::new(),
        line,
        title_at,
        kind_end: kind.end,
    }
}

fn setting_at(source: &str, at: Line, line: usize) -> Option<Setting> {
    let colon = at.start + source[at.start..at.content_end].find(':')?;
    let key = source[trimmed(source, at.start..colon)].to_lowercase();
    if key.is_empty() {
        return None;
    }
    let value = trimmed(source, colon + 1..at.content_end);
    Some(Setting {
        key,
        value: source[value.clone()].to_owned(),
        line,
        at: value,
    })
}

/// The parts, the first one holding the others, and the lines that are nothing.
fn tree(source: &str, lines: &[Line]) -> (Option<Part>, Vec<usize>) {
    let mut open: Vec<Open> = Vec::new();
    let mut stray = Vec::new();
    let mut now = 0;
    for (n, line) in lines.iter().enumerate() {
        let text = &source[line.start..line.content_end];
        let words = text.trim();
        if words.is_empty() || words.starts_with('#') {
            continue;
        }
        if open.is_empty() {
            open.push(Open {
                part: part_at(source, line.start..line.content_end, n),
                parent: 0,
                dash: None,
            });
            continue;
        }
        let indent = indent_of(text);
        while open[now].dash.is_some_and(|dash| indent <= dash) {
            now = open[now].parent;
        }
        if words == "-" || words.starts_with("- ") || words.starts_with("-\t") {
            let dash = line.content_end - text.trim_start().len();
            open.push(Open {
                part: part_at(source, dash + 1..line.content_end, n),
                parent: now,
                dash: Some(indent),
            });
            now = open.len() - 1;
        } else if let Some(setting) = setting_at(source, *line, n) {
            open[now].part.settings.push(setting);
        } else {
            stray.push(n);
        }
    }
    // A part stands after the one that holds it, so from the last to the
    // first each is whole when it is put away.
    while open.len() > 1 {
        if let Some(mut done) = open.pop() {
            done.part.parts.reverse();
            open[done.parent].part.parts.push(done.part);
        }
    }
    let first = open.pop().map(|mut done| {
        done.part.parts.reverse();
        done.part
    });
    (first, stray)
}

fn meant<'a>(word: &str, names: impl Iterator<Item = &'a str>) -> String {
    nearest(word, names).map_or(String::new(), |name| format!(". Did you mean “{name}”?"))
}

/// A word as a message names it: not longer than a line.
pub(super) fn short(text: &str) -> String {
    match text.char_indices().nth(60) {
        Some((at, _)) => format!("{}…", &text[..at]),
        None => text.to_owned(),
    }
}

fn kind_problem(part: &Part) -> String {
    let known = table().parts.keys().map(String::as_str);
    if part.kind.is_empty() {
        return "A dash needs a part after it, such as “- text: Words”".to_owned();
    }
    let tail = meant(&part.kind, known);
    format!("“{}” is not a kind of part{tail}", short(&part.kind))
}

fn notes(root: &Part, stray: &[usize]) -> Vec<Problem> {
    let note = |line, text| Problem {
        level: Level::Note,
        text,
        line,
    };
    let mut all: Vec<Problem> = stray
        .iter()
        .map(|&n| {
            let text = "This line is neither a setting (name: value) nor a part (- kind: title)";
            note(n, text.to_owned())
        })
        .collect();
    for part in root.every() {
        let Some(known) = info(&part.kind) else {
            all.push(note(part.line, kind_problem(part)));
            continue;
        };
        let mut seen = HashSet::new();
        for setting in &part.settings {
            let key = setting.key.as_str();
            let version = key == "version" && part.line == root.line;
            let Some(info) = known.settings.get(key) else {
                if !version {
                    let tail = meant(key, known.settings.keys().map(String::as_str));
                    let text = format!("“{}” is not a setting of {}{tail}", short(key), part.kind);
                    all.push(note(setting.line, text));
                }
                continue;
            };
            if !seen.insert(key) && !info.repeat {
                let text = format!("“{key}” stands twice in this part; only the first counts");
                all.push(note(setting.line, text));
            }
        }
        if let (false, Some(first)) = (known.holds_parts(), part.parts.first()) {
            let text = format!("A {} holds no other parts; put them in a box", part.kind);
            all.push(note(first.line, text));
        }
    }
    all.sort_by_key(|p| p.line);
    all
}

/// The version the first part says it is written in, when that is a number.
fn version_of(part: &Part) -> Option<f64> {
    part.one("version").and_then(|v| v.parse().ok())
}

impl Widget {
    pub fn parse(source: &str) -> Widget {
        let lines = lines_of(source);
        let limit = table().limits.bytes;
        let (part, problems) = if source.len() > limit {
            Err((0, format!("This widget is over {} kB", limit / 1024)))
        } else {
            match tree(source, &lines) {
                (None, _) => Err((0, "This widget is empty".to_owned())),
                (Some(root), _) if version_of(&root).is_some_and(|v| v >= 2.0) => Err((
                    root.all("version").next().map_or(0, |s| s.line),
                    "This widget was made for a newer version of the app".to_owned(),
                )),
                (Some(root), stray) if root.every().iter().any(|p| info(&p.kind).is_some()) => {
                    let notes = notes(&root, &stray);
                    Ok((root, notes))
                }
                (Some(root), _) => Err((root.line, kind_problem(&root))),
            }
        }
        .map_or_else(
            |(line, text)| {
                let level = Level::Refuse;
                (None, vec![Problem { level, text, line }])
            },
            |(root, notes)| (Some(root), notes),
        );
        Widget {
            source: source.to_owned(),
            lines,
            part,
            problems,
        }
    }

    /// The text it was read from, byte for byte.
    pub fn text(&self) -> String {
        self.lines
            .iter()
            .map(|line| &self.source[line.start..line.end])
            .collect()
    }
}
