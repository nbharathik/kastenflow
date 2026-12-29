//! The slides a page makes: which words go on which, and what is said to them. A slide never holds too much: what is
//! more than one slide's worth goes on, under the same title.

use std::collections::{BTreeMap, HashSet};

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use ts_rs::TS;

use super::read::{Part, Piece, read};
use crate::arrange::{Piece as Want, pick};
use crate::ids::{IdGen, SLIDE};
use crate::model::Paragraph;
use crate::page::{self, Block, fingerprint, plain, text_paragraphs};

/// How many lines of the body's type go on a slide, alone and beside a picture.
const LINES: f64 = 8.0;
const LINES_BESIDE: f64 = 6.0;
/// How many characters such a line holds.
const LINE: f64 = 56.0;
const LINE_BESIDE: f64 = 30.0;
/// The rows of a table that can be read across a room, its header not counted.
const ROWS: usize = 9;

model! {
    /// What a slide of a talk is.
    #[derive(Copy)]
    #[serde(rename_all = "camelCase")]
    pub enum SlideKind {
        /// The first slide: the page's title.
        Title,
        /// A part of the talk begins.
        Section,
        Slide,
    }

    /// One slide of a talk, as its page says it.
    #[serde(rename_all = "camelCase")]
    pub struct TalkSlide {
        /// The slide's id in a deck made of the talk: the same while its heading is.
        pub id: String,
        /// 0 for the title slide, else which heading of the first two levels the slide is under.
        pub section: usize,
        /// Which of the slides of its section it is, from 0, and how many there are.
        pub part: usize,
        pub parts: usize,
        pub kind: SlideKind,
        /// The heading as it reads.
        pub heading: String,
        /// The heading as the page writes it.
        pub title: String,
        /// Which of the headings that read like this one it is, from 1.
        pub nth: usize,
        /// The look a person chose, if any.
        #[serde(default)]
        pub look: Option<String>,
        /// The Markdown of what is on the slide, a block each.
        #[serde(default)]
        pub shows: Vec<String>,
        /// Which of `shows` begin a column.
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        pub columns: Vec<usize>,
        /// What is said to it, as Markdown.
        #[serde(default)]
        pub notes: String,
        /// Which block of the section the first one on this slide is, from 0.
        pub first_block: usize,
        /// The same for a slide that says and shows the same.
        pub hash: String,
    }
}

/// Something that is not cut in two: a paragraph, an item of a list with what is under it, a table.
#[derive(Clone, Default)]
struct Unit {
    at: usize,
    markdown: String,
    column: bool,
    /// It follows the unit before it in one list.
    joined: bool,
    is_heading: bool,
    chars: Vec<usize>,
    /// What is said after it.
    said: Vec<String>,
}

/// What stands together on a slide, before it is known to fit.
#[derive(Default)]
struct Group {
    first: Option<usize>,
    /// Said before anything is shown.
    said: Vec<String>,
    units: Vec<Unit>,
    media: Option<Unit>,
    /// The picture or table stands before the words.
    media_first: bool,
}

impl Group {
    fn is_empty(&self) -> bool {
        self.units.is_empty() && self.media.is_none()
    }

    fn say(&mut self, words: String) {
        match self.units.last_mut() {
            Some(unit) => unit.said.push(words),
            None => self.said.push(words),
        }
    }

    fn weight(&self) -> f64 {
        self.units.iter().map(|u| u.lines(LINE)).sum()
    }
}

impl Unit {
    fn lines(&self, line: f64) -> f64 {
        let extra = if self.is_heading { 0.3 } else { 0.0 };
        self.chars
            .iter()
            .map(|n| (*n as f64 / line).ceil().max(1.0) + extra)
            .sum()
    }
}

fn media_of(blocks: &[Block]) -> Option<&Block> {
    blocks.iter().find(|b| {
        matches!(
            b,
            Block::Image { .. } | Block::Table { .. } | Block::Code { .. } | Block::Math { .. }
        )
    })
}

fn lengths(blocks: &[Block]) -> Vec<usize> {
    text_paragraphs(blocks)
        .iter()
        .flat_map(|p| {
            p.text()
                .lines()
                .map(|l| l.chars().count())
                .collect::<Vec<_>>()
        })
        .collect()
}

/// A list cut at the items of its first level; anything else whole.
fn units_of(piece: &Piece) -> Vec<Unit> {
    let whole = |markdown: String, joined: bool, column: bool| Unit {
        at: piece.at,
        chars: lengths(&page::blocks(&markdown)),
        is_heading: matches!(piece.blocks.first(), Some(Block::Heading { .. })),
        markdown,
        column,
        joined,
        said: Vec::new(),
    };
    let is_list = piece.blocks.iter().all(|b| matches!(b, Block::Item { .. }));
    if !is_list {
        return vec![whole(piece.markdown.clone(), false, piece.column)];
    }
    let mut items: Vec<Vec<&str>> = Vec::new();
    for line in piece.markdown.lines() {
        let starts = !line.starts_with([' ', '\t'])
            && matches!(
                page::blocks(line).as_slice(),
                [Block::Item { level: 0, .. }]
            );
        match items.last_mut() {
            Some(item) if !starts => item.push(line),
            _ => items.push(vec![line]),
        }
    }
    items
        .iter()
        .enumerate()
        .map(|(n, lines)| {
            let text = lines.join("\n").trim_end().to_owned();
            whole(text, n > 0, n == 0 && piece.column)
        })
        .collect()
}

/// A table of more rows than can be read, as several, each with the header.
fn tables(piece: &Piece) -> Vec<String> {
    let lines: Vec<&str> = piece.markdown.lines().collect();
    if lines.len() <= ROWS + 3 {
        return vec![piece.markdown.clone()];
    }
    let rows = &lines[2..];
    let each = rows.len().div_ceil(rows.len().div_ceil(ROWS));
    rows.chunks(each)
        .map(|some| [&lines[..2], some].concat().join("\n"))
        .collect()
}

/// Whether a table or some code needs the whole width of a slide.
fn is_wide(block: &Block) -> bool {
    match block {
        Block::Table { rows, .. } => rows.iter().map(Vec::len).max().unwrap_or(0) > 3,
        Block::Code { code, .. } => code.lines().any(|l| l.chars().count() > 38),
        _ => false,
    }
}

/// What a section shows, cut where one picture, table or piece of code makes room for the next.
fn groups(pieces: &[Piece]) -> Vec<Group> {
    let mut out: Vec<Group> = vec![Group::default()];
    for piece in pieces {
        let now = out
            .last_mut()
            .unwrap_or_else(|| unreachable!("never empty"));
        if piece.said {
            now.say(piece.markdown.clone());
            continue;
        }
        let Some(block) = media_of(&piece.blocks) else {
            // Words after a wide table, or many after any, go on.
            let full = now.media.as_ref().is_some_and(|m| {
                let wide = page::blocks(&m.markdown).iter().any(is_wide);
                let more = units_of(piece).iter().map(|u| u.lines(LINE)).sum::<f64>();
                wide && now.weight() + more > 1.0
            });
            if full {
                out.push(Group::default());
            }
            let now = out
                .last_mut()
                .unwrap_or_else(|| unreachable!("never empty"));
            now.first.get_or_insert(piece.at);
            now.units.extend(units_of(piece));
            continue;
        };
        for markdown in match block {
            Block::Table { .. } => tables(piece),
            _ => vec![piece.markdown.clone()],
        } {
            let now = out
                .last_mut()
                .unwrap_or_else(|| unreachable!("never empty"));
            let taken = now.media.is_some() || (is_wide(block) && now.weight() > 1.0);
            if taken {
                out.push(Group::default());
            }
            let now = out
                .last_mut()
                .unwrap_or_else(|| unreachable!("never empty"));
            now.first.get_or_insert(piece.at);
            now.media_first = now.units.is_empty();
            now.media = Some(Unit {
                at: piece.at,
                markdown,
                column: piece.column,
                ..Unit::default()
            });
        }
    }
    out
}

/// The Markdown of units as blocks: the items of a list together again.
fn joined(units: &[Unit]) -> (Vec<String>, Vec<usize>) {
    let mut shows: Vec<String> = Vec::new();
    let mut columns = Vec::new();
    for unit in units {
        match shows.last_mut() {
            Some(last) if unit.joined => {
                last.push('\n');
                last.push_str(&unit.markdown);
            }
            _ => {
                if unit.column {
                    columns.push(shows.len());
                }
                shows.push(unit.markdown.clone());
            }
        }
    }
    (shows, columns)
}

/// Whether the words are drawn as one part (steps, a timeline), which makes its own room.
fn is_one_part(units: &[Unit]) -> bool {
    let (shows, columns) = joined(units);
    if shows.len() != 1 || !columns.is_empty() {
        return false;
    }
    let words: Vec<Paragraph> = text_paragraphs(&page::blocks(&shows[0]));
    pick("", &[Want::Words(&words)]).part.is_some()
}

/// The words of a group in as many parts as they need, of about the same length.
fn cut(group: &Group, look: Option<&str>) -> Vec<Vec<Unit>> {
    let beside = group.media.is_some();
    let (line, most) = if beside {
        (LINE_BESIDE, LINES_BESIDE)
    } else {
        (LINE, LINES)
    };
    let columns = group.units.iter().filter(|u| u.column).count() > 1;
    // Two columns hold twice as much, in shorter lines.
    let (line, most) = if columns {
        (LINE_BESIDE, LINES * 2.0)
    } else {
        (line, most)
    };
    let two = look.is_some_and(|l| l == "columns");
    let most = if two { most * 1.6 } else { most };
    let all: f64 = group.units.iter().map(|u| u.lines(line)).sum();
    if all <= most || columns || (!beside && is_one_part(&group.units)) {
        return vec![group.units.clone()];
    }
    let count = (all / most).ceil();
    let each = all / count;
    let mut out: Vec<Vec<Unit>> = vec![Vec::new()];
    let mut filled = 0.0;
    for unit in &group.units {
        let lines = unit.lines(line);
        let now = out
            .last_mut()
            .unwrap_or_else(|| unreachable!("never empty"));
        if !now.is_empty() && filled + lines / 2.0 > each {
            // A heading goes with what is under it.
            let heading = now
                .pop_if(|last| last.is_heading)
                .into_iter()
                .collect::<Vec<_>>();
            if now.is_empty() {
                *now = heading;
            } else {
                out.push(heading);
                filled = 0.0;
            }
        }
        let now = out
            .last_mut()
            .unwrap_or_else(|| unreachable!("never empty"));
        let mut unit = unit.clone();
        unit.joined &= !now.is_empty();
        now.push(unit);
        filled += lines;
    }
    out
}

/// What a slide shows and what is said to it, before it has a title.
struct Sheet {
    shows: Vec<String>,
    columns: Vec<usize>,
    notes: Vec<String>,
    first: usize,
}

fn sheets(group: &Group, look: Option<&str>) -> Vec<Sheet> {
    cut(group, look)
        .into_iter()
        .enumerate()
        .map(|(n, units)| {
            let (mut shows, mut columns) = joined(&units);
            let mut first = units.first().map(|u| u.at);
            if let (0, Some(media)) = (n, &group.media) {
                first = group.first.or(first);
                if group.media_first {
                    shows.insert(0, media.markdown.clone());
                    columns.iter_mut().for_each(|c| *c += 1);
                    if media.column {
                        columns.insert(0, 0);
                    }
                } else {
                    if media.column {
                        columns.push(shows.len());
                    }
                    shows.push(media.markdown.clone());
                }
            }
            let before = if n == 0 {
                group.said.clone()
            } else {
                Vec::new()
            };
            Sheet {
                shows,
                columns,
                notes: before
                    .into_iter()
                    .chain(units.into_iter().flat_map(|u| u.said))
                    .collect(),
                first: first.unwrap_or(0),
            }
        })
        .collect()
}

/// The short lines a title slide or a section slide carries under its title, taken off the front of the pieces.
fn under_title(pieces: &[Piece]) -> usize {
    let mut taken = 0;
    let mut lines = 0;
    for (n, piece) in pieces.iter().enumerate() {
        if piece.said {
            continue;
        }
        let one_line =
            matches!(piece.blocks.as_slice(), [Block::Paragraph { .. }]) && !piece.column;
        if !one_line || lines == 2 {
            break;
        }
        lines += 1;
        taken = n + 1;
    }
    // What is said among them, or to a title with nothing under it, goes with them.
    taken
        + pieces[taken..]
            .iter()
            .take_while(|piece| piece.said)
            .count()
}

fn cover(pieces: &[Piece]) -> Sheet {
    let of = |said: bool| {
        pieces
            .iter()
            .filter(move |p| p.said == said)
            .map(|p| p.markdown.clone())
            .collect()
    };
    Sheet {
        shows: of(false),
        columns: Vec::new(),
        notes: of(true),
        first: 0,
    }
}

fn is_look(look: &str) -> bool {
    !matches!(look, "" | "auto")
}

fn slides_of(part: &Part, kind: SlideKind) -> Vec<(SlideKind, Sheet)> {
    let mut out = Vec::new();
    let rest = if kind == SlideKind::Slide {
        &part.pieces[..]
    } else {
        let taken = under_title(&part.pieces);
        out.push((kind, cover(&part.pieces[..taken])));
        &part.pieces[taken..]
    };
    let groups = groups(rest);
    let only = groups.len() == 1;
    for group in &groups {
        if group.is_empty() && group.said.is_empty() && !(only && out.is_empty()) {
            continue;
        }
        let look = part.looks.get(out.len()).map(String::as_str);
        let made = sheets(group, look).into_iter();
        out.extend(made.map(|sheet| (SlideKind::Slide, sheet)));
    }
    out
}

/// The heading as it reads: its words without their marks.
fn reads(markdown: &str) -> String {
    match page::blocks(&format!("# {markdown}")).first() {
        Some(Block::Heading { runs, .. }) => plain(runs).trim().to_owned(),
        _ => String::new(),
    }
}

/// A number from some words, the same for the same words: what the ids of a slide start from.
pub(super) fn seed(words: &str) -> u64 {
    u64::from_str_radix(&fingerprint(words), 16).unwrap_or(1)
}

/// The slides of the page whose whole Markdown is `markdown` and which is called `title`.
pub fn plan(markdown: &str, title: &str) -> Vec<TalkSlide> {
    let mut parts = read(markdown);
    let name = match title.trim() {
        "" => "Untitled",
        words => words,
    };
    // A page that writes its title again as its first heading has one title slide, not two.
    let repeated = parts[0].pieces.is_empty()
        && parts
            .get(1)
            .is_some_and(|p| p.level == 1 && reads(&p.heading).eq_ignore_ascii_case(name));
    if repeated {
        parts.remove(0);
    }
    let mut taken = HashSet::new();
    let mut seen: BTreeMap<String, usize> = BTreeMap::new();
    let mut out = Vec::new();
    for (n, part) in parts.iter().enumerate() {
        let kind = match (n, part.level) {
            (0, _) if part.level == 0 || repeated => SlideKind::Title,
            (_, 1) => SlideKind::Section,
            _ => SlideKind::Slide,
        };
        let (heading, words) = if part.level == 0 {
            (name.to_owned(), escaped(name))
        } else {
            (reads(&part.heading), part.heading.clone())
        };
        let nth = if part.level == 0 {
            1
        } else {
            let count = seen.entry(heading.to_lowercase()).or_default();
            *count += 1;
            *count
        };
        let sheets = slides_of(part, kind);
        let parts = sheets.len();
        for (at, (kind, sheet)) in sheets.into_iter().enumerate() {
            let own = format!("{}\n{heading}\n{nth}\n{at}", part.level.min(1));
            let id = IdGen::new(seed(&own)).fresh(SLIDE, |id| taken.contains(id));
            taken.insert(id.clone());
            let look = part.looks.get(at).filter(|l| is_look(l)).cloned();
            let notes = sheet.notes.join("\n\n");
            let says = (kind, &words, &look, &sheet.shows, &sheet.columns, &notes);
            let hash = fingerprint(&serde_json::to_string(&says).unwrap_or_default());
            out.push(TalkSlide {
                id,
                section: part.section,
                part: at,
                parts,
                kind,
                heading: heading.clone(),
                title: words.clone(),
                nth,
                look,
                shows: sheet.shows,
                columns: sheet.columns,
                notes,
                first_block: sheet.first,
                hash,
            });
        }
    }
    out
}

/// A page's title is plain words: what looks like Markdown in it is not.
fn escaped(title: &str) -> String {
    crate::markdown::escape_inline(title, false)
}
