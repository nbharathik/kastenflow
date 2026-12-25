//! Widgets where they stand: as fenced blocks in a page.

use std::ops::Range;

use serde::Serialize;

use super::parse::{Problem, Widget};
use crate::pages::{Kind, Page};

/// Whether the words after a fence say that its block is a widget.
pub fn is_widget(info: &str) -> bool {
    info.split_whitespace().next() == Some("widget")
}

/// The Markdown block of a widget: its lines between fences longer than any
/// row of backticks in them.
pub fn fence(source: &str) -> String {
    let ticks = |line: &str| {
        let line = line.trim_start();
        line.len() - line.trim_start_matches('`').len()
    };
    let longest = source.lines().map(ticks).max().unwrap_or(0);
    let fence = "`".repeat(3.max(longest + 1));
    let eol = if source.contains("\r\n") {
        "\r\n"
    } else {
        "\n"
    };
    let end = if source.is_empty() || source.ends_with('\n') {
        ""
    } else {
        eol
    };
    format!("{fence}widget{eol}{source}{end}{fence}")
}

/// The fence a line opens with, and the words after it.
fn opened(line: &str) -> Option<(char, usize, &str)> {
    if line.starts_with("    ") || line.starts_with('\t') {
        // So far in it is a line of code, not a fence.
        return None;
    }
    let line = line.trim();
    let mark = line.chars().next().filter(|c| matches!(c, '`' | '~'))?;
    let info = line.trim_start_matches(mark);
    let long = line.len() - info.len();
    (long >= 3).then_some((mark, long, info.trim()))
}

/// Where a widget's lines stand in the text of a block, the last line end
/// included; None when the block is no widget.
pub(crate) fn inside(block: &str) -> Option<Range<usize>> {
    let first = block.split_inclusive('\n').next()?;
    let (mark, long, _) = opened(first).filter(|(_, _, info)| is_widget(info))?;
    let last = block.split_inclusive('\n').next_back().unwrap_or_default();
    let closed = first.len() < block.len()
        && opened(last).is_some_and(|(m, n, info)| m == mark && n >= long && info.is_empty());
    let end = block.len() - if closed { last.len() } else { 0 };
    Some(first.len()..end.max(first.len()))
}

/// A widget of a page, named as `edit_page` names it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct PageWidget {
    pub block: String,
    pub hash: String,
    /// The lines between the fences, without the last line end.
    pub source: String,
    /// The first part's kind and title; empty when it cannot be read.
    pub kind: String,
    pub title: String,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub problems: Vec<Problem>,
}

/// The widgets of a page's body, from the top.
pub fn widgets_of(body: &str) -> Vec<PageWidget> {
    let page = Page::parse(body);
    let mut all = Vec::new();
    for block in page.blocks.iter().filter(|b| b.kind == Kind::Code) {
        let (start, end) = page.range_of(block);
        let text = &body[start..end];
        let Some(range) = inside(text) else {
            continue;
        };
        let source = &text[range];
        let source = source.strip_suffix('\n').unwrap_or(source);
        let source = source.strip_suffix('\r').unwrap_or(source);
        let widget = Widget::parse(source);
        let (kind, title) = widget
            .part
            .map_or_else(Default::default, |p| (p.kind, p.title));
        all.push(PageWidget {
            block: block.id.clone(),
            hash: block.hash.clone(),
            source: source.to_owned(),
            kind,
            title,
            problems: widget.problems,
        });
    }
    all
}
