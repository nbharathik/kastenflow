//! What an edit took out of a note, in pieces worth finding again. Two texts
//! are compared by their words alone, so a line that moved, became a heading
//! or grew by what was typed after it counts as still there.

use std::ops::Range;

use crate::frontmatter::split;

/// A sentence longer than this is data, not writing.
const MAX_SENTENCE: usize = 8_000;
/// A removed piece ends after this much, and the next one begins.
const LONG: usize = 4_000;

/// Whether `c` belongs to a script written without spaces between words.
pub(crate) fn unspaced(c: char) -> bool {
    matches!(u32::from(c),
        0x0E00..=0x0EFF | 0x1000..=0x109F | 0x1780..=0x17FF | 0x3040..=0x30FF
        | 0x3400..=0x4DBF | 0x4E00..=0x9FFF | 0xF900..=0xFAFF | 0x20000..=0x3FFFF)
}

/// A line without what makes it a list item, a heading or a quote; None in
/// the second place when it has no such mark.
fn unmarked(line: &str) -> (&str, bool) {
    let mut rest = line.trim_start();
    let mut marked = false;
    loop {
        let digits = rest.bytes().take_while(u8::is_ascii_digit).count();
        let mark = match rest.as_bytes().get(digits) {
            Some(b'.' | b')') if (1..=9).contains(&digits) => digits + 1,
            _ if rest.starts_with(['-', '*', '+', '>']) => 1,
            _ => rest.bytes().take_while(|b| *b == b'#').count(),
        };
        let after = &rest[mark..];
        if mark == 0 || !after.starts_with([' ', '\t']) {
            break;
        }
        marked = true;
        rest = after.trim_start();
    }
    for tick in ["[ ] ", "[x] ", "[X] "] {
        rest = rest.strip_prefix(tick).unwrap_or(rest);
    }
    (rest, marked || rest.starts_with('|'))
}

/// The words of `text` in small letters with one space between them.
pub(crate) fn words_of(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for line in text.lines() {
        for word in unmarked(line).0.split(|c: char| !c.is_alphanumeric()) {
            if word.is_empty() {
                continue;
            }
            if !out.is_empty() {
                out.push(' ');
            }
            out.extend(word.chars().flat_map(char::to_lowercase));
        }
    }
    out
}

/// Whether there is enough in `words` to look for.
fn worth_finding(words: &str) -> bool {
    let whole = words.chars().filter(|c| unspaced(*c)).count();
    let letters = words.chars().filter(|c| c.is_alphabetic()).count();
    whole >= 5 || (words.split(' ').count() >= 3 && letters >= 12)
}

/// Where the sentences of `line` end.
fn sentence_ends(line: &str) -> Vec<usize> {
    let mut ends = Vec::new();
    let mut chars = line.char_indices().peekable();
    while let Some((at, c)) = chars.next() {
        let next = chars.peek().map(|(_, c)| *c);
        let ends_here = matches!(c, '。' | '！' | '？')
            || (matches!(c, '.' | '!' | '?' | '…') && next.is_some_and(char::is_whitespace));
        if ends_here {
            ends.push(at + c.len_utf8());
        }
    }
    if ends.last() != Some(&line.len()) {
        ends.push(line.len());
    }
    ends
}

/// The pieces of the body of `was` that are not in `now` any more, as they
/// were written: neighbouring sentences of one paragraph together. `told`
/// says of a sentence's words that their going is known from elsewhere.
pub(crate) fn removed(was: &str, now: Option<&str>, told: &dyn Fn(&str) -> bool) -> Vec<String> {
    let body = split(was).body;
    let now = split(now.unwrap_or_default()).body;
    let kept: std::collections::HashSet<&str> = now.lines().map(str::trim).collect();
    let mut left: Option<String> = None;
    let mut out = Vec::new();
    let mut run: Option<Range<usize>> = None;
    let mut at = 0;
    for whole in body.split_inclusive('\n') {
        let line = whole.trim_end();
        let start = at;
        at += whole.len();
        if line.trim().is_empty() || kept.contains(line.trim()) {
            close(body, run.take(), &mut out);
            continue;
        }
        let (text, marked) = unmarked(line);
        if marked {
            close(body, run.take(), &mut out);
        }
        // The first sentence takes the line's mark with it.
        let skip = line.len() - text.len();
        let mut from = start;
        for end in sentence_ends(text) {
            let range = from..start + skip + end;
            from = range.end;
            let words = words_of(&body[range.clone()]);
            if words.is_empty() {
                continue;
            }
            let left = left.get_or_insert_with(|| words_of(now));
            if left.contains(&words) || told(&words) || range.len() > MAX_SENTENCE {
                close(body, run.take(), &mut out);
                continue;
            }
            if run.as_ref().is_some_and(|r| r.len() > LONG) {
                close(body, run.take(), &mut out);
            }
            run = Some(run.take().map_or(range.start, |r| r.start)..range.end);
        }
    }
    close(body, run, &mut out);
    out
}

fn close(body: &str, run: Option<Range<usize>>, out: &mut Vec<String>) {
    if let Some(run) = run {
        let text = body[run].trim();
        if worth_finding(&words_of(text)) {
            out.push(text.replace("\r\n", "\n"));
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn gone(was: &str, now: &str) -> Vec<String> {
        removed(was, Some(now), &|_| false)
    }

    #[test]
    fn a_line_that_moved_or_grew_or_changed_its_mark_is_still_there() {
        let was = "- [ ] Call the boat yard\n\nThe ferry leaves at noon from the ta\n";
        let now = "The ferry leaves at noon from the table pier.\n\n## Call the boat yard\n";
        assert!(gone(was, now).is_empty());
        let wrapped = "The ferry leaves\nat noon from the\npier";
        assert!(gone(wrapped, "The ferry leaves at noon from the pier").is_empty());
    }

    #[test]
    fn only_the_sentences_that_went_are_kept() {
        let was = "The ferry leaves at noon. Anna has the only key. We walk home.";
        let now = "The ferry leaves at noon. We walk home.";
        assert_eq!(gone(was, now), ["Anna has the only key."]);
    }

    #[test]
    fn neighbours_stay_together_and_list_items_apart() {
        let was = "One long line of words\nand another after it.\n\n- first of the items\n- second of the items\n";
        assert_eq!(
            gone(was, ""),
            [
                "One long line of words\nand another after it.",
                "- first of the items",
                "- second of the items"
            ]
        );
    }

    #[test]
    fn frontmatter_and_trifles_are_left_out() {
        let was = "---\ntitle: a title that was here\n---\nyes ok\n\n---\n\n| a | b |\n";
        assert!(gone(was, "").is_empty());
        assert_eq!(gone("明日は図書館に行く。\n", ""), ["明日は図書館に行く。"]);
    }
}
