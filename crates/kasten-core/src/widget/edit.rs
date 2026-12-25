//! Changing a widget: only the bytes of the values that changed are other
//! ones. Every other line, known or not, stays as it was written.

use super::parse::{Line, Part, Widget};
use crate::error::{Error, Result};

/// Settings to change, by name: the values (a line for each), or None to take
/// the setting out. `title` is the part's title.
pub type Changes = [(String, Option<Vec<String>>)];

/// `text` in place of the bytes `start..end`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Patch {
    pub start: usize,
    pub end: usize,
    pub text: String,
}

/// A line of the widget as it will be.
struct Out {
    content: String,
    /// The lines that are added under it.
    under: Vec<String>,
    gone: bool,
}

/// A value on one line: line breaks become a space, the spaces round it go.
fn one_line(value: &str) -> String {
    let lines: Vec<&str> = value
        .split(['\n', '\r'])
        .filter(|line| !line.is_empty())
        .collect();
    lines.join(" ").trim().to_owned()
}

/// A setting's name that can stand before a colon and be read back as itself.
fn clean_key(key: &str) -> Result<String> {
    let key = key.trim().to_lowercase();
    let plain = |c: char| c.is_alphanumeric() || matches!(c, '_' | '-' | ' ');
    if key.is_empty() || key.starts_with('-') || !key.chars().all(plain) {
        return Err(Error::Invalid(format!(
            "“{}” cannot be the name of a setting",
            super::parse::short(&key)
        )));
    }
    Ok(key)
}

fn setting_line(indent: &str, key: &str, value: &str) -> String {
    let space = if value.is_empty() { "" } else { " " };
    format!("{indent}{key}:{space}{value}")
}

struct Editor<'a> {
    widget: &'a Widget,
    out: Vec<Out>,
}

impl Editor<'_> {
    fn line(&self, n: usize) -> Line {
        self.widget.lines[n]
    }

    /// The spaces a line begins with.
    fn indent(&self, n: usize) -> String {
        let line = self.line(n);
        self.widget.source[line.start..line.content_end]
            .chars()
            .take_while(|c| matches!(c, ' ' | '\t'))
            .collect()
    }

    /// `text` in place of `start..end`, bytes of the line `n`.
    fn write(&mut self, n: usize, start: usize, end: usize, text: &str) {
        let line = self.line(n);
        let source = &self.widget.source;
        self.out[n].content = format!(
            "{}{text}{}",
            &source[line.start..start],
            &source[end..line.content_end]
        );
    }

    fn title(&mut self, part: &Part, title: &str) {
        let at = &part.title_at;
        if title == part.title {
            return;
        }
        if title.is_empty() {
            self.write(part.line, part.kind_end, at.end, "");
        } else if at.is_empty() {
            // A lone colon, if there is one, makes place for the new title.
            let line = self.line(part.line);
            let rest = &self.widget.source[part.kind_end..line.content_end];
            let end = if rest.trim_start().starts_with(':') {
                line.content_end
            } else {
                part.kind_end
            };
            self.write(part.line, part.kind_end, end, &format!(": {title}"));
        } else {
            self.write(part.line, at.start, at.end, title);
        }
    }

    fn setting(&mut self, part: &Part, key: &str, values: &[String]) {
        let there: Vec<_> = part.all(key).collect();
        for (n, setting) in there.iter().enumerate() {
            match values.get(n) {
                None => self.out[setting.line].gone = true,
                Some(value) if *value == setting.value => {}
                Some(value) => {
                    let before = self.widget.source[..setting.at.start].chars().next_back();
                    let space = setting.at.is_empty() && !value.is_empty() && before == Some(':');
                    let text = format!("{}{value}", if space { " " } else { "" });
                    self.write(setting.line, setting.at.start, setting.at.end, &text);
                }
            }
        }
        if values.len() <= there.len() {
            return;
        }
        let children = part.parts.first().map_or(usize::MAX, |p| p.line);
        let last = there
            .last()
            .copied()
            .or_else(|| part.settings.iter().rfind(|s| s.line < children));
        let (under, indent) = match last {
            Some(setting) => (setting.line, self.indent(setting.line)),
            None => {
                let line = self.line(part.line);
                let begin = &self.widget.source[line.start..line.content_end];
                let first = self
                    .widget
                    .part
                    .as_ref()
                    .is_some_and(|p| p.line == part.line);
                let further = match (first, begin.starts_with('\t')) {
                    (true, _) => "",
                    (false, true) => "\t",
                    (false, false) => "  ",
                };
                (part.line, self.indent(part.line) + further)
            }
        };
        for value in &values[there.len()..] {
            let line = setting_line(&indent, key, value);
            self.out[under].under.push(line);
        }
    }

    /// What each line became, as the bytes that differ.
    fn patches(self) -> Vec<Patch> {
        let source = &self.widget.source;
        let lines = &self.widget.lines;
        let end_of = |line: &Line| &source[line.content_end..line.end];
        let usual = lines
            .first()
            .map(end_of)
            .filter(|end| !end.is_empty())
            .unwrap_or("\n");
        let open_end = !source.ends_with('\n');
        let last_kept = self
            .out
            .iter()
            .rposition(|out| !out.gone || !out.under.is_empty());
        let mut patches = Vec::new();
        for (n, (line, out)) in lines.iter().zip(self.out).enumerate() {
            let end = Some(end_of(line))
                .filter(|e| !e.is_empty())
                .unwrap_or(usual);
            let own = (!out.gone).then_some(out.content);
            let mut text = String::new();
            for written in own.iter().chain(&out.under) {
                text.push_str(written);
                text.push_str(end);
            }
            // A text whose last line had no end goes on having none.
            if open_end && Some(n) == last_kept {
                text.truncate(text.len() - end.len());
            }
            patches.extend(differing(source, line.start, line.end, &text));
        }
        patches
    }
}

/// The part of `start..end` that `text` changes: what the two share at either
/// end is left alone.
fn differing(source: &str, start: usize, end: usize, text: &str) -> Option<Patch> {
    let old = &source[start..end];
    if old == text {
        return None;
    }
    let same = |a: &mut dyn Iterator<Item = char>, b: &mut dyn Iterator<Item = char>| -> usize {
        a.zip(b)
            .take_while(|(x, y)| x == y)
            .map(|(x, _)| x.len_utf8())
            .sum()
    };
    let head = same(&mut old.chars(), &mut text.chars());
    let tail = same(
        &mut old[head..].chars().rev(),
        &mut text[head..].chars().rev(),
    );
    Some(Patch {
        start: start + head,
        end: end - tail,
        text: text[head..text.len() - tail].to_owned(),
    })
}

/// The bytes `changes` to the part at `path` change.
pub(crate) fn patches(widget: &Widget, path: &[usize], changes: &Changes) -> Result<Vec<Patch>> {
    let Some(root) = &widget.part else {
        let why = widget.problems.first().map_or("", |p| p.text.as_str());
        return Err(Error::Invalid(format!("This widget cannot be read: {why}")));
    };
    let Some(part) = root.at(path) else {
        return Err(Error::Invalid(format!(
            "There is no part at the path {path:?} of this widget; a path is the number of each part on the way down, from 0, and [] is the first part"
        )));
    };
    let source = &widget.source;
    let mut editor = Editor {
        widget,
        out: widget
            .lines
            .iter()
            .map(|line| Out {
                content: source[line.start..line.content_end].to_owned(),
                under: Vec::new(),
                gone: false,
            })
            .collect(),
    };
    let mut named = Vec::new();
    for (key, values) in changes {
        let key = clean_key(key)?;
        if named.contains(&key) {
            return Err(Error::Invalid(format!("“{key}” is named twice")));
        }
        let values: Vec<String> = values.iter().flatten().map(|v| one_line(v)).collect();
        if key == "title" {
            editor.title(part, &values.join(" "));
        } else {
            editor.setting(part, &key, &values);
        }
        named.push(key);
    }
    Ok(editor.patches())
}

/// `source` with the settings of the part at `path` changed. Refused when the
/// widget cannot be read or has no such part.
pub fn change(source: &str, path: &[usize], changes: &Changes) -> Result<String> {
    let patches = patches(&Widget::parse(source), path, changes)?;
    let mut text = String::with_capacity(source.len());
    let mut at = 0;
    for patch in patches {
        text.push_str(&source[at..patch.start]);
        text.push_str(&patch.text);
        at = patch.end;
    }
    text.push_str(&source[at..]);
    Ok(text)
}
