//! The items of a list block, nested ones too, each with the lines it covers.

use super::lines::{Line, indent, is_blank, strip_cols};
use super::scan_list::{Marker, list_interrupts, list_marker};
use super::scan_rules::{fence_closes, fence_open, is_thematic};

/// One item: its lines (from 0 in the list, both included, no blank ones at
/// the end) and the item it is in.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Item {
    pub first: usize,
    pub last: usize,
    pub parent: Option<usize>,
}

/// An item that is still open while the lines are read.
struct Open {
    index: usize,
    content_col: usize,
    fence: Option<(char, usize)>,
}

impl Open {
    fn new(index: usize, text: &str, marker: &Marker) -> Open {
        Open {
            index,
            content_col: marker.content_col,
            fence: fence_open(text.get(marker.content_at..).unwrap_or("")),
        }
    }
}

/// The items of the list that covers `lines`. Where a line's place is unsure
/// it stays with the item above it.
pub(crate) fn items(lines: &[Line]) -> Vec<Item> {
    let mut out: Vec<Item> = Vec::new();
    let mut open: Vec<Open> = Vec::new();
    for (n, line) in lines.iter().enumerate() {
        let text = line.text;
        if is_blank(text) {
            continue;
        }
        let cols = indent(text);
        let mut holding = open.iter().take_while(|o| cols >= o.content_col).count();
        let base = holding.checked_sub(1).map_or(0, |i| open[i].content_col);
        let inner = strip_cols(text, base);
        let fenced = holding == open.len() && open.last().is_some_and(|o| o.fence.is_some());
        let marker = (!fenced && cols - base <= 3 && !is_thematic(inner))
            .then(|| list_marker(text))
            .flatten()
            // The first item of a list in an item, right under its words.
            .filter(|_| {
                holding < open.len()
                    || n == 0
                    || is_blank(lines[n - 1].text)
                    || list_interrupts(inner)
            });
        if let Some(marker) = marker {
            open.truncate(holding);
            let index = out.len();
            out.push(Item {
                first: n,
                last: n,
                parent: open.last().map(|o| o.index),
            });
            open.push(Open::new(index, text, &marker));
            holding = open.len();
        } else if holding < open.len() && n > 0 && !is_blank(lines[n - 1].text) {
            // A line that goes on with the words of the item above it.
            holding = open.len();
        } else {
            open.truncate(holding.max(1));
            holding = open.len();
            if let Some(last) = open.last_mut() {
                last.fence = match last.fence {
                    Some(fence) => (!fence_closes(inner, fence)).then_some(fence),
                    None => fence_open(inner),
                };
            }
        }
        for item in &open[..holding] {
            out[item.index].last = n;
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::super::lines::split_lines;
    use super::*;

    fn spans(body: &str) -> Vec<(usize, usize, Option<usize>)> {
        items(&split_lines(body))
            .into_iter()
            .map(|i| (i.first, i.last, i.parent))
            .collect()
    }

    #[test]
    fn items_know_their_lines_and_the_item_they_are_in() {
        assert_eq!(
            spans("- a\n  - b\n\n    more\n  - c\nlazy\n- d\n"),
            [(0, 5, None), (1, 3, Some(0)), (4, 5, Some(0)), (6, 6, None)]
        );
        assert_eq!(
            spans("1. a\n   ```\n   - no\n\n   ```\n2. b\n"),
            [(0, 4, None), (5, 5, None)]
        );
        // A number in the words is no list.
        assert_eq!(spans("- a\n  2024. was fine\n"), [(0, 1, None)]);
    }
}
