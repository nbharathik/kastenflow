//! What a move takes out of a page: whole blocks that are neighbours, or
//! whole items of one list. A range that would cut through a block (half a
//! table, half a fence, half a toggle) is refused.

use super::blocks::{Block, Kind, Page};
use super::items::{Item, items};
use super::lines::{Line, indent, is_blank, split_lines, strip_cols, trim_indent};
use super::scan_list::list_marker;
use super::steps::BlockRef;
use super::taken_names::only_name;
use crate::error::{Error, Result};

/// The bytes a move takes, from the start of a line to the end of one.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct CutOut {
    pub start: usize,
    pub end: usize,
    /// The indentation and marker of the first item, when only some items of
    /// a list go: what stands in their place is an item of that list.
    pub marker: Option<String>,
    /// How many columns of indentation the text loses.
    outdent: usize,
}

impl CutOut {
    /// The text as it goes: its own bytes, items without the indentation in
    /// front of them.
    pub(crate) fn text(&self, body: &str) -> String {
        let text = &body[self.start..self.end];
        if self.outdent == 0 {
            return text.to_owned();
        }
        text.split_inclusive('\n')
            .map(|line| outdented(line, self.outdent))
            .collect()
    }
}

/// `line` without up to `cols` columns of indentation. A tab that reached
/// over the cut becomes the blanks it stood for, so what is under it stays
/// as deep as it was.
fn outdented(line: &str, cols: usize) -> String {
    let rest = strip_cols(line, cols);
    let left = indent(line).saturating_sub(cols);
    if is_blank(line) || indent(rest) == left {
        rest.to_owned()
    } else {
        format!("{}{}", " ".repeat(left), trim_indent(rest))
    }
}

/// Whether what starts at `at` is read as blocks of its own there: a new
/// block begins, or another item of the list above.
pub(crate) fn starts_apart(body: &str, at: usize) -> bool {
    let page = Page::parse(body);
    let top = |b: &&Block| b.parent.is_none();
    let begins = page.blocks.iter().filter(top).any(|b| b.at.start == at);
    let goes_on = page.blocks.iter().filter(top).any(|b| {
        matches!(b.kind, Kind::List | Kind::Todo)
            && b.at.start < at
            && b.at.end > at
            && indent(&body[at..]) <= 3
            && list_marker(body[at..].lines().next().unwrap_or("")).is_some()
    });
    at == 0 || begins || goes_on
}

fn refused(why: &str) -> Error {
    Error::Invalid(why.to_owned())
}

impl Page<'_> {
    /// The blocks `refs` name, which must be neighbours in order.
    pub(crate) fn cut_refs(&self, refs: &[BlockRef]) -> Result<CutOut> {
        Ok(self.cut_blocks(&self.run_of(refs)?))
    }

    /// The lines `from` to `to` of the body (from 0, both included).
    pub(crate) fn cut_lines(&self, from: usize, to: usize) -> Result<CutOut> {
        let lines = split_lines(self.body);
        if from > to || to >= lines.len() {
            return Err(refused("Those lines are not on this page"));
        }
        let filled = |i: &usize| !is_blank(lines[*i].text);
        let Some(first) = (from..=to).find(filled) else {
            return Err(refused("There is nothing on those lines to move"));
        };
        let last = (first..=to).rev().find(filled).unwrap_or(first);
        let (start, end) = (lines[first].start, lines[last].end);
        if let Some(blocks) = self.blocks_filling(start, end)? {
            return Ok(self.cut_blocks(&blocks));
        }
        self.cut_items(&lines, first, last).ok_or_else(|| {
            refused(
                "That would cut a block in two. Choose whole blocks, or whole items of one list. Nothing was moved",
            )
        })
    }

    /// The neighbouring blocks that fill `start..end`, or None when no blocks
    /// do.
    fn blocks_filling(&self, start: usize, end: usize) -> Result<Option<Vec<&Block>>> {
        let inside = |b: &Block| b.at.start >= start && b.at.end <= end;
        let tops: Vec<&Block> = self
            .blocks
            .iter()
            .filter(|b| inside(b) && !b.parent.is_some_and(|p| inside(&self.blocks[p])))
            .collect();
        let (Some(first), Some(last)) = (tops.first(), tops.last()) else {
            return Ok(None);
        };
        if first.at.start != start || last.at.end != end {
            return Ok(None);
        }
        if tops.iter().any(|b| b.kind == Kind::Column) {
            return Err(refused(
                "A column cannot be moved on its own. Move the blocks in it, or all of the columns",
            ));
        }
        let siblings = self.siblings(first);
        let position = |b: &Block| siblings.iter().position(|&s| self.blocks[s].id == b.id);
        let in_a_row = tops.iter().enumerate().all(|(n, b)| {
            position(b)
                .zip(position(first))
                .is_some_and(|(at, f)| at == f + n)
        });
        Ok(in_a_row.then_some(tops))
    }

    fn cut_blocks(&self, blocks: &[&Block]) -> CutOut {
        let (start, mut end) = self.run_span(blocks);
        // The name of a table, a quote or a picture is alone on a line under it.
        if let Some(last) = blocks.last() {
            let siblings = self.siblings(last);
            let next = siblings
                .iter()
                .position(|&s| self.blocks[s].id == last.id)
                .and_then(|at| siblings.get(at + 1))
                .map(|&s| &self.blocks[s]);
            if let Some(name) = next.filter(|b| only_name(self.source(b))) {
                end = name.at.end;
            }
        }
        CutOut {
            start,
            end,
            marker: None,
            outdent: 0,
        }
    }

    /// Whole items of one list, next to each other, that fill the lines
    /// `first..=last`.
    fn cut_items(&self, lines: &[Line], first: usize, last: usize) -> Option<CutOut> {
        let (start, end) = (lines[first].start, lines[last].end);
        let list = self.blocks.iter().find(|b| {
            matches!(b.kind, Kind::List | Kind::Todo) && b.at.start <= start && b.at.end >= end
        })?;
        let top = lines.iter().position(|l| l.start == list.at.start)?;
        let count = split_lines(self.source(list)).len();
        let all = items(&lines[top..top + count]);
        let (first, last) = (first - top, last - top);
        let inside = |i: &Item| i.first >= first && i.last <= last;
        let tops: Vec<&Item> = all
            .iter()
            .filter(|i| inside(i) && !i.parent.is_some_and(|p| inside(&all[p])))
            .collect();
        let (one, end_one) = (tops.first()?, tops.last()?);
        let whole = one.first == first && end_one.last == last;
        if !whole || tops.iter().any(|i| i.parent != one.parent) {
            return None;
        }
        let text = lines[top + first].text;
        let lead = text.len() - trim_indent(text).len();
        let width = trim_indent(text)
            .find([' ', '\t'])
            .unwrap_or(text.len() - lead);
        list_marker(text)?;
        Some(CutOut {
            start,
            end,
            marker: Some(text[..lead + width].to_owned()),
            outdent: indent(text),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn cut(body: &str, from: usize, to: usize) -> Result<(String, Option<String>)> {
        let cut = Page::parse(body).cut_lines(from, to)?;
        Ok((cut.text(body), cut.marker))
    }

    #[test]
    fn whole_blocks_are_taken_without_the_blank_lines_round_them() {
        let body = "a\n\nb\nb2\n\n| x |\n| - |\n\n^t\n\nc\n";
        assert_eq!(cut(body, 1, 4).unwrap(), ("b\nb2".into(), None));
        assert_eq!(cut(body, 0, 3).unwrap(), ("a\n\nb\nb2".into(), None));
        // A table takes its name along.
        assert_eq!(cut(body, 5, 6).unwrap().0, "| x |\n| - |\n\n^t");
        assert!(cut(body, 1, 1).is_err());
        assert!(cut(body, 10, 11).is_err());
    }

    #[test]
    fn half_a_block_is_refused() {
        let body = "| x |\n| - |\n| y |\n\n```\na\n\nb\n```\n\n<details>\n<summary>S</summary>\n\nin\n\n</details>\n";
        for (from, to) in [(0, 1), (2, 2), (4, 5), (5, 5), (10, 13), (13, 15)] {
            assert!(cut(body, from, to).is_err(), "{from}..{to}");
        }
        assert_eq!(cut(body, 13, 13).unwrap().0, "in");
        assert_eq!(cut(body, 4, 8).unwrap().0, "```\na\n\nb\n```");
        assert_eq!(
            cut(body, 10, 15).unwrap().0,
            "<details>\n<summary>S</summary>\n\nin\n\n</details>"
        );
    }

    #[test]
    fn items_of_a_list_go_whole_and_lose_the_indentation_before_them() {
        let body = "- a\n  - b\n    more\n\n    - c\n  - d\n- e\n";
        let dash = |m: &str| Some(m.to_owned());
        assert_eq!(
            cut(body, 1, 4).unwrap(),
            ("- b\n  more\n\n  - c".into(), dash("  -"))
        );
        assert_eq!(cut(body, 1, 5).unwrap().0, "- b\n  more\n\n  - c\n- d");
        assert_eq!(cut(body, 6, 6).unwrap(), ("- e".into(), dash("-")));
        assert_eq!(cut(body, 0, 6).unwrap().1, None);
        for (from, to) in [(0, 1), (1, 2), (2, 2), (4, 5), (5, 6)] {
            assert!(cut(body, from, to).is_err(), "{from}..{to}");
        }
        assert_eq!(
            cut("1. a\n2) b\n", 0, 0).unwrap(),
            ("1. a".into(), None),
            "another delimiter is another list"
        );
        assert_eq!(cut("- a\n\t- b\n\t\t- c\n", 1, 2).unwrap().0, "- b\n\t- c");
        assert_eq!(cut("- a\n  - b\n\t- c\n", 1, 2).unwrap().0, "- b\n  - c");
        // A marker in a fence is text.
        assert!(cut("- a\n  ```\n  - b\n  ```\n- c\n", 2, 2).is_err());
    }
}
