//! One line of a thought, read word by word.

mod days;

use super::marks::{bare, closed, is_block, tag_of, todo_box, todo_word, whole_box};
use super::when::{Now, When, plain_when};
use super::{Meaning, Part, Project, Reading, has_tag};
use crate::dates::due_at;

/// The most words a day and its time take.
const MOST: usize = 7;
/// A space as the app's reader takes one: a byte order mark is, the old "next
/// line" control letter is not.
pub(crate) fn is_space(c: char) -> bool {
    (c.is_whitespace() && c != '\u{85}') || c == '\u{feff}'
}

/// A line as it was understood.
pub(super) struct Line {
    pub todo: bool,
    /// Its box as typed, when it has a whole one.
    pub typed_box: Option<String>,
    pub text: String,
    pub tags: Vec<String>,
    pub project: Option<Project>,
    pub parts: Vec<Part>,
}

struct Word<'a> {
    text: &'a str,
    at: usize,
    /// In code or a link: nothing in it is a mark.
    closed: bool,
    /// A mark of its own, not part of what is said.
    mark: bool,
    /// A tag, also one left as words: a day may stand before it at the end.
    tag: bool,
    /// What it is written as; none for one that goes.
    out: Option<String>,
}

struct Reader<'a> {
    words: Vec<Word<'a>>,
    parts: Vec<Part>,
    reading: &'a Reading,
    now: Option<Now<'a>>,
    /// Whether the line names a day, and whether one was read from its words.
    day: bool,
    dated: bool,
}

/// Reads `whole`. `alone` says the thought is this line only, so a day at its
/// end needs no mark.
pub(super) fn read_line(
    whole: &str,
    reading: &Reading,
    now: Option<Now>,
    projects: &[Project],
    alone: bool,
) -> Line {
    let always = reading.todo;
    let mark = todo_box(whole).or_else(|| todo_word(whole));
    let mut parts = Vec::new();
    let marked = mark.filter(|&end| {
        always
            || keep(
                &mut parts,
                reading,
                Part {
                    key: "todo".to_owned(),
                    said: whole[..end].trim_matches(is_space).to_owned(),
                    meaning: Meaning::Todo,
                },
            )
    });
    // A mark that was left as words says it is no to-do, whatever day it names.
    let note = mark.is_some() && marked.is_none();
    let doing = marked.is_some() || always;
    let said = marked.map_or_else(|| whole.trim_matches(is_space), |end| &whole[end..]);
    let block = !doing && is_block(whole);
    let mut reader = Reader {
        words: words_of(said),
        parts,
        reading,
        now,
        day: due_at(said).is_some(),
        dated: false,
    };
    let (tags, project) = reader.names(if block { &[] } else { projects });
    if !block && !note {
        reader.day_with_a_sign();
        if alone || doing {
            let end = reader.said_end(0);
            reader.repeats(end);
            reader.day_at_the_end(end, doing);
            reader.day_first();
        }
    }
    let todo = doing || reader.dated;
    if todo
        && !doing
        && let Some(why) = reader
            .parts
            .iter()
            .find(|p| matches!(p.meaning, Meaning::When { .. } | Meaning::Repeat { .. }))
    {
        // Taking its day for words makes it a note again.
        let part = Part {
            key: why.key.clone(),
            said: String::new(),
            meaning: Meaning::Todo,
        };
        reader.parts.insert(0, part);
    }
    // A note's tags at its ends are only tags; one inside a sentence is a word of it as well.
    if !todo && reader.says(0, 0) {
        for word in reader.words.iter_mut().take_while(|w| w.mark) {
            word.out = None;
        }
        for word in reader.words.iter_mut().rev().take_while(|w| w.mark) {
            word.out = None;
        }
    }
    Line {
        todo,
        typed_box: marked.and(whole_box(whole)).map(str::to_owned),
        text: reader.text(said),
        tags,
        project,
        parts: reader.parts,
    }
}

/// Keeps a part, unless it is one to leave as words.
fn keep(parts: &mut Vec<Part>, reading: &Reading, part: Part) -> bool {
    let kept = !reading.off.contains(&part.key);
    if kept {
        parts.push(part);
    }
    kept
}

fn words_of(said: &str) -> Vec<Word<'_>> {
    let closed = closed(said);
    said.split(is_space)
        .filter(|text| !text.is_empty())
        .map(|text| {
            let at = text.as_ptr() as usize - said.as_ptr() as usize;
            let end = at + text.len();
            Word {
                text,
                at,
                closed: closed.iter().any(|&(from, to)| at < to && end > from),
                mark: false,
                tag: false,
                out: Some(text.to_owned()),
            }
        })
        .collect()
}

impl Reader<'_> {
    fn keep(&mut self, key: String, said: &str, meaning: Meaning) -> bool {
        let said = said.to_owned();
        keep(&mut self.parts, self.reading, Part { key, said, meaning })
    }

    fn phrase(&self, from: usize, to: usize) -> String {
        let words: Vec<&str> = self.words[from..to].iter().map(|w| w.text).collect();
        words.join(" ")
    }

    /// Whether none of the words is code or a link.
    fn free(&self, from: usize, to: usize) -> bool {
        self.words[from..to].iter().all(|w| !w.closed)
    }

    fn any_mark(&self, from: usize, to: usize) -> bool {
        self.words[from..to].iter().any(|w| w.mark)
    }

    /// Whether anything is left to do or say without the words `from` to `to`.
    fn says(&self, from: usize, to: usize) -> bool {
        self.words.iter().enumerate().any(|(i, w)| {
            (i < from || i >= to) && !w.mark && w.text.contains(char::is_alphanumeric)
        })
    }

    /// The end of the words without the marks and tags behind them.
    fn said_end(&self, least: usize) -> usize {
        let mut end = self.words.len();
        while end > least && (self.words[end - 1].mark || self.words[end - 1].tag) {
            end -= 1;
        }
        end
    }

    fn when(&self, phrase: &str) -> Option<When> {
        plain_when(phrase, self.now?)
    }

    /// The tags and the project the words name.
    fn names(&mut self, projects: &[Project]) -> (Vec<String>, Option<Project>) {
        let mut tags: Vec<String> = Vec::new();
        let mut project = None;
        for i in 0..self.words.len() {
            let Word {
                text, closed, mark, ..
            } = self.words[i];
            if closed || mark {
                continue;
            }
            if let Some(tag) = tag_of(text) {
                self.words[i].tag = true;
                let key = format!("tag:{}", tag.to_lowercase());
                if self.reading.off.contains(&key) {
                    continue;
                }
                self.words[i].mark = true;
                if !has_tag(&tags, tag) {
                    let tag = tag.to_owned();
                    tags.push(tag.clone());
                    self.keep(key, text, Meaning::Tag { tag });
                }
            } else if project.is_none() && text.len() > 1 && text.starts_with('>') {
                project = self.project_at(i, projects);
            }
        }
        (tags, project)
    }

    /// The project `>name` at `i` is, by the most words that are one.
    fn project_at(&mut self, i: usize, projects: &[Project]) -> Option<Project> {
        for to in (i + 1..=self.words.len().min(i + MOST)).rev() {
            let said = self.phrase(i, to);
            let name = bare(&said[1..]).to_lowercase();
            let found = projects
                .iter()
                .find(|p| p.slug.to_lowercase() == name)
                .or_else(|| {
                    projects
                        .iter()
                        .find(|p| p.title.trim_matches(is_space).to_lowercase() == name)
                });
            let Some(found) = found.filter(|_| self.free(i, to)) else {
                continue;
            };
            let Project { slug, title } = found.clone();
            let key = format!("project:{slug}");
            if !self.keep(key, &said, Meaning::Project { slug, title }) {
                continue;
            }
            for word in &mut self.words[i..to] {
                word.mark = true;
                word.out = None;
            }
            return Some(found.clone());
        }
        None
    }

    /// The line as it is written, with the spaces it was typed with.
    fn text(&self, said: &str) -> String {
        let mut text = String::new();
        let mut before = 0;
        for (i, word) in self.words.iter().enumerate() {
            if let Some(out) = &word.out {
                if !text.is_empty() && i > 0 {
                    text.push_str(&said[before..word.at]);
                }
                text.push_str(out);
            }
            before = word.at + word.text.len();
        }
        text
    }
}
