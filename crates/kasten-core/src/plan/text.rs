//! The changes of a plan to a page's text: words that become a link, a link
//! that leads nowhere sent to a page, open tasks lifted out. Every byte that
//! is not part of the change stays.

use std::ops::Range;

use crate::error::{Error, Result};
use crate::extract::{extract, fence_after};
use crate::links::{parts, path_key, scan};
use crate::pages::{Kind, Page, indent, is_blank, list_marker, strip_cols, with_eol};
use crate::sections::append_under;

/// How a link names a page: what stands first in it, and the words to show
/// when those are not the page's title.
pub(crate) type Target = (String, Option<String>);

/// The link to `target`, showing `words` when given.
fn link(target: &Target, words: Option<&str>) -> String {
    let (name, shown) = target;
    match words.or(shown.as_deref()) {
        Some(words) if words != name => format!("[[{name}|{words}]]"),
        _ => format!("[[{name}]]"),
    }
}

/// `text` added at the end of `body`, its lines ended as `eol`.
pub(crate) fn at_end(body: &str, text: &str, eol: &str) -> Result<String> {
    let out = append_under(body, &with_eol(text, eol), None)?;
    // A body with no line end of its own says nothing of how the file ends
    // its lines.
    Ok(if eol == "\r\n" && !body.contains('\n') {
        out.replace("\r\n", "\n").replace('\n', "\r\n")
    } else {
        out
    })
}

/// The link at the end of the page.
pub(crate) fn link_at_end(body: &str, target: &Target, eol: &str) -> Result<String> {
    at_end(body, &link(target, None), eol)
}

/// The first place `words` stand in running text made a link to `target`.
pub(crate) fn link_words(body: &str, words: &str, target: &Target) -> Option<String> {
    let at = Page::parse(body)
        .blocks
        .iter()
        .filter(|b| {
            matches!(
                b.kind,
                Kind::Paragraph | Kind::List | Kind::Todo | Kind::Quote | Kind::Callout
            )
        })
        .find_map(|b| words_in(body, b.at.start..b.at.end, words))?;
    Some(format!(
        "{}{}{}",
        &body[..at.start],
        link(target, Some(words)),
        &body[at.end..]
    ))
}

/// Where `words` stand in the lines of `body` in `range`, on their own and
/// not inside a link, code, a formula or an address.
fn words_in(body: &str, range: Range<usize>, words: &str) -> Option<Range<usize>> {
    let mut fence = None;
    let mut start = range.start;
    for raw in body[range].split_inclusive('\n') {
        let line = raw.trim_end_matches(['\n', '\r']);
        let (after, marker) = fence_after(fence, line);
        fence = after;
        let table = line.trim_start().starts_with('|');
        if !marker && fence.is_none() && !table {
            let taken = taken(line);
            let found = line.match_indices(words).find(|(at, _)| {
                let end = at + words.len();
                let edge = |c: Option<char>| !c.is_some_and(char::is_alphanumeric);
                edge(line[..*at].chars().next_back())
                    && edge(line[end..].chars().next())
                    && !taken.iter().any(|t| t.start < end && *at < t.end)
            });
            if let Some((at, _)) = found {
                return Some(start + at..start + at + words.len());
            }
        }
        start += raw.len();
    }
    None
}

/// The parts of a line that are not plain words: code, links, tags in angle
/// brackets, formulas and addresses.
fn taken(line: &str) -> Vec<Range<usize>> {
    let mut out = Vec::new();
    let mut at = 0;
    while let Some(c) = line[at..].chars().next() {
        let rest = &line[at..];
        let end = match c {
            '\\' => rest.chars().take(2).map(char::len_utf8).sum(),
            '`' => {
                let run = rest.len() - rest.trim_start_matches('`').len();
                rest[run..]
                    .find(&rest[..run])
                    .map_or(run, |close| run + close + run)
            }
            '[' => bracket(rest),
            '<' => rest.find('>').map_or(1, |close| close + 1),
            '$' => rest[1..].find('$').map_or(1, |close| close + 2),
            _ => {
                at += c.len_utf8();
                continue;
            }
        };
        out.push(at..at + end);
        at += end;
    }
    let mut from = 0;
    for word in line.split(char::is_whitespace) {
        if word.contains("://") || word.starts_with("www.") {
            out.push(from..from + word.len());
        }
        from += word.len()
            + line[from + word.len()..]
                .chars()
                .next()
                .map_or(0, char::len_utf8);
    }
    out
}

/// How long the link or the bracket is that `text` starts with.
fn bracket(text: &str) -> usize {
    let mut depth = 0;
    for (at, c) in text.char_indices() {
        match c {
            '[' => depth += 1,
            ']' => depth -= 1,
            _ => {}
        }
        if depth == 0 {
            let end = at + 1;
            return match text[end..].starts_with('(') {
                true => text[end..].find(')').map_or(end, |close| end + close + 1),
                false => end,
            };
        }
    }
    1
}

/// Every link to `old` sent to `target`; a heading and the words it shows
/// stay. None when there is no such link.
pub(crate) fn fix_links(body: &str, old: &str, target: &Target) -> Option<String> {
    let old = path_key(old);
    let mut out = String::with_capacity(body.len() + 32);
    let mut last = 0;
    for span in scan::link_spans(body) {
        let inner = &body[span.clone()];
        if path_key(parts(inner).target) != old {
            continue;
        }
        let mut rest = inner.find(['|', '#']).unwrap_or(inner.len());
        // In a table the bar before the words is written `\|`.
        if inner[rest..].starts_with('|') && inner[..rest].ends_with('\\') {
            rest -= 1;
        }
        let rest = &inner[rest..];
        out.push_str(&body[last..span.start]);
        out.push_str(&target.0);
        out.push_str(rest);
        // A `|` would end a table's cell, and an embed shows no words.
        let line = body[..span.start].rfind('\n').map_or(0, |at| at + 1);
        let bare = body[line..].trim_start().starts_with('|')
            || body[..span.start].ends_with("![[")
            || rest.contains('|');
        if let Some(shown) = target.1.as_deref().filter(|_| !bare) {
            out.push('|');
            out.push_str(shown);
        }
        last = span.end;
    }
    if last == 0 {
        return None;
    }
    out.push_str(&body[last..]);
    Some(out)
}

/// A task as a plan may give it: with or without its box.
fn task_words(task: &str) -> &str {
    let task = task.trim();
    ["- [ ] ", "* [ ] ", "+ [ ] "]
        .iter()
        .find_map(|mark| task.strip_prefix(mark))
        .unwrap_or(task)
        .trim()
}

/// Takes the open tasks `wanted` out of `body`, each with what is indented
/// under it: the body with a link to `target` where the first one stood, and
/// what was taken out.
pub(crate) fn lift_tasks(
    body: &str,
    wanted: &[String],
    target: &Target,
) -> Result<(String, String)> {
    let lines: Vec<&str> = body.split_inclusive('\n').collect();
    let plain = |line: usize| lines[line].trim_end_matches(['\n', '\r']);
    // Each open task and its words. One in a quote cannot be lifted out as lines.
    let open: Vec<(usize, &str)> = extract(body)
        .tasks
        .iter()
        .filter(|t| !t.done)
        .filter_map(|t| {
            let text = plain(t.line);
            let from = list_marker(text)?.content_at + "[ ]".len();
            Some((t.line, text.get(from..)?.trim()))
        })
        .collect();
    let mut found: Vec<Range<usize>> = Vec::new();
    for task in wanted {
        let words = task_words(task);
        let line = open
            .iter()
            .find(|(line, text)| *text == words && !found.iter().any(|r| r.start == *line))
            .map(|(line, _)| *line)
            .ok_or_else(|| Error::Invalid(format!("There is no open task “{words}” there")))?;
        found.push(line..item_end(&lines, line));
    }
    found.sort_by_key(|r| (r.start, usize::MAX - r.end));
    let mut spans: Vec<Range<usize>> = Vec::new();
    for range in found {
        // One under another that goes too goes with it.
        if spans.last().is_none_or(|last| range.start >= last.end) {
            spans.push(range);
        }
    }
    let Some(first) = spans.first().map(|span| span.start) else {
        return Err(Error::Invalid("Name the tasks to move".to_owned()));
    };

    let mut left = String::with_capacity(body.len());
    let mut lifted = String::new();
    for (number, line) in lines.iter().enumerate() {
        let Some(span) = spans.iter().find(|span| span.contains(&number)) else {
            left.push_str(line);
            continue;
        };
        if number == first {
            let text = plain(number);
            let mark = list_marker(text).map_or(0, |m| m.content_at);
            left.push_str(&text[..mark]);
            left.push_str(&link(target, None));
            left.push_str(&line[text.len()..]);
        }
        lifted.push_str(strip_cols(line, indent(plain(span.start))));
        if !line.ends_with('\n') {
            lifted.push('\n');
        }
    }
    Ok((left, lifted))
}

/// The line after the last one of the list item that starts at `line`.
fn item_end(lines: &[&str], line: usize) -> usize {
    let own = indent(lines[line]);
    // After a blank line only what stands under the item's words is still in it.
    let under = list_marker(lines[line].trim_end()).map_or(own + 1, |m| m.content_col);
    let mut end = line + 1;
    let mut blank = false;
    for (number, text) in lines.iter().enumerate().skip(line + 1) {
        if is_blank(text.trim_end_matches('\n')) {
            blank = true;
            continue;
        }
        if indent(text) < if blank { under } else { own + 1 } {
            break;
        }
        end = number + 1;
    }
    end
}

#[cfg(test)]
mod tests {
    use super::*;

    fn to(name: &str) -> Target {
        (name.to_owned(), None)
    }

    #[test]
    fn words_become_a_link_where_they_are_plain_text() {
        let body = "# Red paint\n\n`paint` [paint](x) [[paint]] https://x.org/paint repaint $paint$\n\n```\npaint\n```\n\n| paint |\n| --- |\n\n- Mix paint, then paint.\n";
        let out = link_words(body, "paint", &to("Colours")).unwrap();
        assert_eq!(out, body.replace("Mix paint", "Mix [[Colours|paint]]"));
        assert_eq!(
            link_words("Überall Öl", "Öl", &to("Öl")).unwrap(),
            "Überall [[Öl]]"
        );
        assert!(link_words("# paint\n", "paint", &to("x")).is_none());
        let far: Target = ("projects/a/pages/x".into(), Some("X".into()));
        assert_eq!(
            link_words("an X", "X", &far).unwrap(),
            "an [[projects/a/pages/x|X]]"
        );
    }

    #[test]
    fn broken_links_keep_their_heading_and_words() {
        let body = "[[Old]] [[old#Part|this]] ![[Old]] [[Older]] `[[Old]]`\n";
        assert_eq!(
            fix_links(body, "Old", &to("New")).unwrap(),
            "[[New]] [[New#Part|this]] ![[New]] [[Older]] `[[Old]]`\n"
        );
        let far: Target = ("library/new".into(), Some("New".into()));
        assert_eq!(
            fix_links("[[Old]]\n\n| [[Old]] |\n", "Old", &far).unwrap(),
            "[[library/new|New]]\n\n| [[library/new]] |\n"
        );
        assert_eq!(
            fix_links("| [[Old\\|this]] |\n", "Old", &far).unwrap(),
            "| [[library/new\\|this]] |\n"
        );
        assert!(fix_links(body, "Oldest", &to("New")).is_none());
    }

    #[test]
    fn tasks_go_with_what_is_under_them_and_leave_a_link() {
        let body = "A\r\n\r\n- [ ] one\r\n  more\r\n\r\n  - [ ] two\r\n- [x] done\r\n1. [ ] three\r\n\r\nEnd";
        let (left, lifted) =
            lift_tasks(body, &["two".into(), "- [ ] one".into()], &to("Tasks")).unwrap();
        assert_eq!(
            left,
            "A\r\n\r\n- [[Tasks]]\r\n- [x] done\r\n1. [ ] three\r\n\r\nEnd"
        );
        assert_eq!(lifted, "- [ ] one\r\n  more\r\n\r\n  - [ ] two\r\n");
        assert!(lift_tasks(body, &["done".into()], &to("T")).is_err());
        assert!(lift_tasks(body, &[], &to("T")).is_err());
        assert_eq!(at_end("", &lifted, "\r\n").unwrap(), lifted);
        assert_eq!(
            at_end("- [ ] a", "- [ ] b", "\n").unwrap(),
            "- [ ] a\n- [ ] b\n"
        );
    }
}
