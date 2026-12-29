//! Names of blocks, as Obsidian writes them: `^` then letters, digits and
//! hyphens, after a space at the end of a paragraph, a list item or a heading,
//! or alone on a line after a table, a code block, a quote or a whole list.
//! A link goes to one as it goes to a heading: `[[Page#^name]]`. A name is no
//! word of the page, so previews leave it out.

use super::blocks::{Block, Kind, Page};
use super::lines::{Line, is_blank, split_lines, trim_indent};
use super::scan::interrupts_paragraph;
use super::scan_list::list_marker;
use super::scan_rules::fence_open;
use crate::error::{Error, Result};
use crate::extract::fence_after;

/// How long a name made here is.
const LENGTH: usize = 6;

/// A line cut at the name it ends in: the text before it (its blanks at the
/// end gone) and the name without its `^`. The text is empty for a name alone.
pub fn split_name(line: &str) -> Option<(&str, &str)> {
    let line = line.trim_end();
    let (text, name) = line.rsplit_once('^')?;
    let named = !name.is_empty() && name.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-');
    (named && (text.is_empty() || text.ends_with(char::is_whitespace)))
        .then(|| (text.trim_end(), name))
}

/// `line` without the name it ends in, if it has one.
pub(crate) fn without_name(line: &str) -> &str {
    split_name(line).map_or(line, |(text, _)| text)
}

/// The names in a page's body, in order, outside code and equations.
pub fn names_in(body: &str) -> Vec<&str> {
    let mut out = Vec::new();
    let mut fence = None;
    let mut math = false;
    for line in body.lines() {
        let (after, marker) = fence_after(fence, line);
        fence = after;
        if marker || fence.is_some() {
            continue;
        }
        if line.trim() == "$$" {
            math = !math;
        } else if !math && let Some((_, name)) = split_name(line) {
            out.push(name);
        }
    }
    out
}

/// Whether the body has a block of that name, in any case.
pub fn has_name(body: &str, name: &str) -> bool {
    let name = name.trim_start_matches('^');
    names_in(body).iter().any(|n| n.eq_ignore_ascii_case(name))
}

/// A short name no block of `body` has yet.
fn new_name(body: &str, mut random: impl FnMut() -> u128) -> String {
    loop {
        let mut rest = random();
        let name: String = (0..LENGTH)
            .map(|_| {
                let at = (rest % 36) as u8;
                rest /= 36;
                char::from(if at < 10 { b'0' + at } else { b'a' + at - 10 })
            })
            .collect();
        if !has_name(body, &name) {
            return name;
        }
    }
}

/// The body with a name on the block that `line` (from 0) is in, and the name;
/// the body as it is when the block has one.
pub(crate) fn named(
    body: &str,
    line: usize,
    random: impl FnMut() -> u128,
) -> Result<(String, String)> {
    let lines = split_lines(body);
    let nothing = || Error::Invalid("There is no block to name on that line".to_owned());
    let at = lines
        .get(line)
        .filter(|l| !is_blank(l.text))
        .ok_or_else(nothing)?;
    let page = Page::parse(body);
    // The innermost block: the last listed of those the line is in.
    let block = page
        .blocks
        .iter()
        .rfind(|b| b.at.start <= at.start && at.start < b.at.end)
        .ok_or_else(nothing)?;
    let inline = match block.kind {
        Kind::List | Kind::Todo => Some(item_end(&lines, line, block).ok_or_else(nothing)?),
        Kind::Paragraph | Kind::Heading if !alone(page.source(block)) => {
            Some(words_end(&lines, block))
        }
        Kind::Divider | Kind::Columns | Kind::Column => return Err(nothing()),
        // A line of its own that is a name already is no block.
        _ if split_name(page.source(block)).is_some_and(|(text, _)| text.is_empty()) => {
            return Err(nothing());
        }
        _ => None,
    };
    if let Some(last) = inline {
        let last = &lines[last];
        if let Some((_, name)) = split_name(last.text) {
            return Ok((body.to_owned(), name.to_owned()));
        }
        let name = new_name(body, random);
        let end = last.start + last.text.trim_end().len();
        return Ok((
            format!("{} ^{name}{}", &body[..end], &body[last.end..]),
            name,
        ));
    }
    let next = lines
        .iter()
        .find(|l| l.start >= block.at.end && !is_blank(l.text));
    if let Some(("", name)) = next.and_then(|l| split_name(l.text)) {
        return Ok((body.to_owned(), name.to_owned()));
    }
    let name = new_name(body, random);
    let (before, after) = body.split_at(block.at.end);
    let eol = page.eol;
    // The blank line that follows stays; one is put there when none does.
    let rest = after.strip_prefix(eol).unwrap_or(after);
    let gap = if rest.is_empty() || rest.starts_with(['\n', '\r']) {
        ""
    } else {
        eol
    };
    let end = if after.is_empty() { "" } else { eol };
    Ok((format!("{before}{eol}{eol}^{name}{end}{gap}{rest}"), name))
}

/// Whether a paragraph is a picture, an embed or a link and nothing else: it
/// is drawn as a block of its own only while no word stands beside it, so its
/// name goes on a line below.
fn alone(source: &str) -> bool {
    let text = source.trim();
    !text.contains('\n')
        && ((text.starts_with("![") && text.ends_with(')') && text.matches("](").count() == 1)
            || (text.trim_start_matches('!').starts_with("[[")
                && text.find("]]") == Some(text.len() - 2)))
}

/// The last line with the block's words: a heading's rule under it is none.
fn words_end(lines: &[Line], block: &Block) -> usize {
    let inside = |l: &Line| l.start >= block.at.start && l.start < block.at.end;
    let first = lines.iter().position(inside).unwrap_or(0);
    let last = lines.iter().rposition(inside).unwrap_or(first);
    if block.kind == Kind::Heading && last > first {
        last - 1
    } else {
        last
    }
}

/// The last line of the words of the list item that `line` is in, before what
/// stands in the item under them.
fn item_end(lines: &[Line], line: usize, block: &Block) -> Option<usize> {
    let first = (0..=line)
        .rev()
        .take_while(|&i| lines[i].start >= block.at.start)
        .find(|&i| list_marker(lines[i].text).is_some())?;
    let marker = list_marker(lines[first].text)?;
    if fence_open(&lines[first].text[marker.content_at..]).is_some() {
        return None;
    }
    let mut last = first;
    for (i, next) in lines.iter().enumerate().skip(first + 1) {
        let text = trim_indent(next.text);
        if next.start >= block.at.end
            || is_blank(text)
            || list_marker(text).is_some()
            || interrupts_paragraph(text)
        {
            break;
        }
        last = i;
    }
    Some(last)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn name(body: &str, line: usize) -> String {
        named(body, line, || 1 + 36 * 11).unwrap().0
    }

    #[test]
    fn a_name_ends_a_line_after_a_space_and_nothing_else_is_one() {
        assert_eq!(split_name("Some words ^a-1"), Some(("Some words", "a-1")));
        assert_eq!(split_name("^t1  "), Some(("", "t1")));
        for no in [
            "x^2", "a ^b c", "[^1]", "a \\^b", "a ^", "a ^b_c", "`a ^b`", "$x ^2$",
        ] {
            assert_eq!(split_name(no), None, "{no}");
        }
        assert_eq!(
            names_in("a ^one\n\n```\nb ^two\n```\n\n$$\nx ^2\n$$\n\n- c ^three\n"),
            ["one", "three"]
        );
        assert!(has_name("a ^One\n", "^one"));
    }

    #[test]
    fn a_name_goes_where_the_kind_of_block_has_it() {
        assert_eq!(
            name("One\ntwo\n\nThree\n", 0),
            "One\ntwo ^1b0000\n\nThree\n"
        );
        assert_eq!(name("Last", 0), "Last ^1b0000");
        assert_eq!(name("Head\n====\n", 0), "Head ^1b0000\n====\n");
        assert_eq!(
            name("- a\n  more\n  - b\n- c\n", 0),
            "- a\n  more ^1b0000\n  - b\n- c\n"
        );
        assert_eq!(name("- a\n  - b\n- c\n", 1), "- a\n  - b ^1b0000\n- c\n");
        assert_eq!(
            name("| a |\n| - |\n| 1 |\n\nAfter\n", 2),
            "| a |\n| - |\n| 1 |\n\n^1b0000\n\nAfter\n"
        );
        assert_eq!(
            name("```\ncode\n```\nAfter\n", 1),
            "```\ncode\n```\n\n^1b0000\n\nAfter\n"
        );
        assert_eq!(name("> q\r\n", 0), "> q\r\n\r\n^1b0000\r\n");
        assert_eq!(name("![a](b.png)\n", 0), "![a](b.png)\n\n^1b0000\n");
    }

    #[test]
    fn a_block_with_a_name_keeps_it() {
        for (body, line) in [("One ^x\n", 0), ("> q\n\n^x\n", 0), ("- a ^x\n  - b\n", 0)] {
            assert_eq!(
                named(body, line, || 1).unwrap(),
                (body.to_owned(), "x".to_owned())
            );
        }
        // A name that is taken is not made again.
        let mut next = [1, 2].into_iter();
        let (body, made) = named("One\n\nTwo ^100000\n", 0, || next.next().unwrap()).unwrap();
        assert_eq!(
            (body.as_str(), made.as_str()),
            ("One ^200000\n\nTwo ^100000\n", "200000")
        );
        assert!(named("One\n\n---\n", 2, || 1).is_err());
        assert!(named("One\n\n---\n", 1, || 1).is_err());
        assert!(named("One\n", 9, || 1).is_err());
    }
}
