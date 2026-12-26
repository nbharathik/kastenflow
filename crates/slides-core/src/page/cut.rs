//! The pieces that blocks of a page are cut in when they do not all fit on one slide (`fit.rs`): between two blocks or two points of a list,
//! and a block that is too long by itself between two of its rows, lines, sentences or words.

use super::build::is_media;
use super::parse::{Span, spans};
use super::{Block, plain};

/// The smallest a cut goes in: a block, an item of a list, or a whole quote.
#[derive(Clone)]
pub(super) struct Unit {
    pub blocks: Vec<Block>,
    pub line: usize,
    pub end: usize,
    pub markdown: String,
}

impl Unit {
    pub fn is_item(&self) -> bool {
        matches!(self.blocks.first(), Some(Block::Item { .. }))
    }

    /// It only leads to what comes after it, so it does not stand alone at the foot of a slide.
    pub fn leads(&self) -> bool {
        matches!(
            self.blocks.first(),
            Some(Block::Heading { .. } | Block::Rule)
        )
    }

    pub fn media(&self) -> Option<&Block> {
        self.blocks.first().filter(|b| is_media(b))
    }

    pub fn is_words(&self) -> bool {
        self.media().is_none() && !matches!(self.blocks.first(), Some(Block::Rule))
    }
}

pub(super) fn units(markdown: &str) -> Vec<Unit> {
    let lines: Vec<&str> = markdown.lines().collect();
    let mut out: Vec<Unit> = Vec::new();
    for Span { block, line, end } in spans(&lines) {
        match out.last_mut().filter(|unit| unit.line == line) {
            Some(unit) => unit.blocks.push(block),
            None => out.push(Unit {
                blocks: vec![block],
                line,
                end,
                markdown: lines[line..end].join("\n"),
            }),
        }
    }
    out
}

/// The ways to cut a block that is too long by itself, from the shortest first part to the longest.
pub(super) fn cuts(unit: &Unit) -> Vec<Vec<(String, String)>> {
    let lines: Vec<&str> = unit.markdown.lines().collect();
    match unit.blocks.as_slice() {
        [Block::Table { rows, .. }] if rows.len() > 2 && lines.len() == rows.len() + 1 => {
            let head = lines[..2].join("\n");
            vec![
                (3..lines.len())
                    .map(|at| {
                        (
                            lines[..at].join("\n"),
                            format!("{head}\n{}", lines[at..].join("\n")),
                        )
                    })
                    .collect(),
            ]
        }
        // A diagram written as text is one thing, and so is a widget.
        [Block::Code { code, language }] if !matches!(language.as_str(), "mermaid" | "widget") => {
            let count = code.split('\n').count();
            let (open, close) = (lines[0], fence_of(lines[0]));
            let inner = &lines[1..(count + 1).min(lines.len())];
            vec![
                (1..inner.len())
                    .map(|at| {
                        (
                            format!("{open}\n{}\n{close}", inner[..at].join("\n")),
                            format!("{open}\n{}\n{close}", inner[at..].join("\n")),
                        )
                    })
                    .collect(),
            ]
        }
        [Block::Paragraph { runs }] => {
            let whole = squeezed(&plain(runs));
            let text = unit.markdown.as_str();
            let spaces: Vec<usize> = text
                .char_indices()
                .filter(|(_, c)| c.is_whitespace())
                .map(|(at, _)| at)
                .collect();
            let ends = |at: &usize| text[..*at].ends_with(['.', '!', '?', '\u{2026}']);
            let sentences: Vec<usize> = spaces.iter().copied().filter(ends).collect();
            // A cut inside bold words or a link would break them, so only those that read the same are taken.
            let sound = |at: usize| {
                let (head, tail) = (text[..at].trim_end(), text[at..].trim_start());
                let words = |part: &str| match units(part).as_slice() {
                    [Unit { blocks: one, .. }] => match one.as_slice() {
                        [Block::Paragraph { runs }] => Some(plain(runs)),
                        _ => None,
                    },
                    _ => None,
                };
                let both = format!("{}{}", words(head)?, words(tail)?);
                (squeezed(&both) == whole).then(|| (head.to_owned(), tail.to_owned()))
            };
            [sentences, spaces]
                .into_iter()
                .map(|places| places.into_iter().filter_map(sound).collect())
                .collect()
        }
        _ => Vec::new(),
    }
}

fn squeezed(text: &str) -> String {
    text.chars().filter(|c| !c.is_whitespace()).collect()
}

/// What closes the fence that a line opens.
fn fence_of(line: &str) -> String {
    let line = line.trim_start();
    let mark = line.chars().next().unwrap_or('`');
    line.chars().take_while(|c| *c == mark).collect()
}
