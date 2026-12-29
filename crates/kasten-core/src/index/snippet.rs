//! The words shown of a note that was found: those round the best place in
//! it, or each line that matches. Marks are found in the text as it is shown,
//! after its Markdown marks are taken out, so they always fit what the reader
//! sees.

use super::fold::{Folded, fold};
use super::look::{Spot, Word, closest, held, inside_of, marks, spots};
use crate::extract::fence_after;
use crate::readable::readable;
use crate::search::{Passage, Span};

/// How many characters a piece of text shown for a hit has.
const SHOWN: usize = 160;
/// A longer line is cut round the match before it is cleaned.
const LONG_LINE: usize = 4000;
/// The place `chars` characters before `at`, or after it.
fn step(text: &str, at: usize, chars: usize, back: bool) -> usize {
    if back {
        text[..at]
            .char_indices()
            .rev()
            .take(chars)
            .last()
            .map_or(at, |(i, _)| i)
    } else {
        text[at..]
            .char_indices()
            .nth(chars)
            .map_or(text.len(), |(i, _)| at + i)
    }
}

/// About `width` characters of `text` round the bytes `from..to`, cut
/// between words where there are any.
fn round(text: &str, from: usize, to: usize, width: usize) -> String {
    if text.chars().nth(width).is_none() {
        return text.trim().to_owned();
    }
    let mut start = step(text, from, width / 3, true);
    if start > 0
        && let Some(space) = text[start..from].find(' ')
    {
        start += space + 1;
    }
    let mut end = step(text, start, width, false).max(to);
    // Near the end of the text, what is left over goes before the match.
    if end == text.len() {
        let early = step(text, end, width, true).min(start);
        start = match text[early..start].find(' ') {
            Some(space) if early > 0 => early + space + 1,
            _ => early,
        };
    } else if let Some(space) = text[to..end].rfind(' ') {
        end = to + space;
    }
    format!(
        "{}{}{}",
        if start > 0 { "…" } else { "" },
        text[start..end].trim(),
        if end < text.len() { "…" } else { "" }
    )
}

/// The text and marks of one line of a note, cut round what matches in it.
fn shown(line: &str, words: &[Word], inside: &[bool], width: usize) -> String {
    let place = |text: &str| -> Option<(usize, usize)> {
        let folded = Folded::of(text);
        let spots = spots(&folded.text, words, inside);
        let near = closest(&spots, words.len())?;
        Some((
            folded.byte(near[0].at),
            folded.byte(near[near.len() - 1].end),
        ))
    };
    let mut line = line.trim();
    if line.len() > LONG_LINE
        && let Some((from, _)) = place(line)
    {
        let start = step(line, from, LONG_LINE / 8, true);
        line = &line[start..step(line, from, LONG_LINE / 8, false)];
    }
    let clean = readable(line);
    let (text, (from, to)) = match place(&clean) {
        Some(found) => (clean, found),
        // Only what the reader does not see matches, such as an address.
        None => match place(line) {
            Some(found) => (line.to_owned(), found),
            None => (clean, (0, 0)),
        },
    };
    let to = to.min(step(&text, from, width / 2, false)).max(from);
    round(&text, from, to, width)
}

/// The number and place of each heading of a body, folded or not.
pub(super) fn headings(body: &str) -> Vec<(usize, usize, usize)> {
    let mut out = Vec::new();
    if !body.contains('#') {
        return out;
    }
    let mut fence = None;
    let mut at = 0;
    for (number, line) in body.split('\n').enumerate() {
        let (after, marker) = fence_after(fence, line);
        fence = after;
        if !marker && fence.is_none() {
            let hashes = line.bytes().take_while(|b| *b == b'#').count();
            if (1..=6).contains(&hashes) && line[hashes..].starts_with([' ', '\t']) {
                out.push((number, at, at + line.len()));
            }
        }
        at += line.len() + 1;
    }
    out
}

fn line_of(text: &str, at: usize) -> usize {
    text.as_bytes()[..at]
        .iter()
        .filter(|b| **b == b'\n')
        .count()
}

/// The words round a place of a note, what to light in them, and the heading
/// they stand under.
#[derive(Debug, Default, PartialEq, Eq)]
pub(super) struct Snippet {
    pub text: String,
    pub marks: Vec<Span>,
    pub heading: Option<String>,
}

/// The best place of a note: where its words stand closest together, in the
/// text before a heading when one word is all there is. `folded` is `body`
/// folded, and `spots` where the words stand in it.
pub(super) fn snippet(
    body: &str,
    folded: &str,
    spots: &[Spot],
    words: &[Word],
    inside: &[bool],
) -> Snippet {
    let headings = headings(folded);
    let in_heading = |spot: &Spot| {
        headings
            .iter()
            .any(|(_, from, to)| (*from..*to).contains(&spot.at))
    };
    let text_only: Vec<Spot> = spots.iter().copied().filter(|s| !in_heading(s)).collect();
    let enough = held(&text_only, words.len()) == held(spots, words.len());
    let from = if enough { &text_only[..] } else { spots };
    let Some(near) = closest(from, words.len()) else {
        return Snippet::default();
    };
    let first = line_of(folded, near[0].at);
    let last = line_of(folded, near[near.len() - 1].at);
    let lines: Vec<&str> = body.split('\n').collect();
    let line = |n: usize| lines.get(n).copied().unwrap_or_default();
    let mut text = if first == last {
        shown(line(first), words, inside, SHOWN)
    } else {
        let start = shown(line(first), words, inside, SHOWN / 2);
        let end = shown(line(last), words, inside, SHOWN / 2);
        let gap = if last == first + 1 || start.ends_with('…') {
            " "
        } else {
            " … "
        };
        format!("{start}{gap}{end}")
    };
    // A short line reads better with what follows it.
    for next in lines.iter().skip(last + 1).take(4) {
        let length = text.chars().count();
        if length > SHOWN / 2 || text.ends_with('…') || next.starts_with('#') {
            break;
        }
        let more = readable(next.get(..LONG_LINE).unwrap_or(next));
        if !more.is_empty() {
            text = format!("{text} {}", round(&more, 0, 0, SHOWN - length));
        }
    }
    Snippet {
        marks: marks(&text, words, inside),
        text,
        heading: headings
            .iter()
            .rfind(|(number, ..)| *number <= first)
            .map(|(number, ..)| readable(line(*number))),
    }
}

/// The lines of `body` that match, at most `limit`: those with the most
/// words, in the order of the note.
pub(super) fn passages(body: &str, title: &str, words: &[Word], limit: usize) -> Vec<Passage> {
    let folded = fold(body);
    let inside = inside_of(&[&folded, &fold(title)], words);
    let mut lines: Vec<(usize, usize)> = folded
        .split('\n')
        .enumerate()
        .map(|(n, line)| (n, held(&spots(line, words, &inside), words.len())))
        .filter(|(_, held)| *held > 0)
        .collect();
    lines.sort_by_key(|(n, held)| (std::cmp::Reverse(*held), *n));
    lines.truncate(limit);
    lines.sort_unstable();
    let headings = headings(&folded);
    let texts: Vec<&str> = body.split('\n').collect();
    lines
        .into_iter()
        .map(|(line, _)| {
            let text = shown(texts[line], words, &inside, SHOWN);
            Passage {
                line,
                marks: marks(&text, words, &inside),
                text,
                heading: headings
                    .iter()
                    .rfind(|(number, ..)| *number <= line)
                    .map(|(number, ..)| readable(texts[*number])),
            }
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn asked(query: &str) -> Vec<Word> {
        query
            .split(' ')
            .filter_map(|word| Word::of(word, false))
            .collect()
    }

    fn placed(body: &str, query: &str) -> Snippet {
        let words = asked(query);
        let folded = fold(body);
        let inside = inside_of(&[&folded], &words);
        let found = spots(&folded, &words, &inside);
        snippet(body, &folded, &found, &words, &inside)
    }

    #[test]
    fn shows_where_all_words_stand_together() {
        let body = "# One\nA camera.\n\n## Two **bold**\nThe [camera](https://x.y) and its **lens** cap.\n\n# Three\nA lens.\n";
        let found = placed(body, "lens camera");
        assert_eq!(found.text, "The camera and its lens cap.");
        assert_eq!(found.marks, [[4, 10], [19, 23]]);
        assert_eq!(found.heading.as_deref(), Some("Two bold"));
        // The text before the heading that says the same.
        assert_eq!(
            placed("# Lens\nMy lens is old.", "lens").text,
            "My lens is old."
        );
        assert_eq!(
            placed("# Lens\nOther words.", "lens").heading.as_deref(),
            Some("Lens")
        );
    }

    #[test]
    fn cuts_long_lines_round_the_match() {
        let body = format!("{} needle {}", "häy ".repeat(3000), "straw ".repeat(3000));
        let found = placed(&body, "needle");
        assert!(
            found.text.starts_with('…') && found.text.ends_with('…'),
            "{}",
            found.text
        );
        assert!(found.text.chars().count() <= SHOWN + 2);
        let units: Vec<u16> = found.text.encode_utf16().collect();
        let [from, to] = found.marks[0];
        assert_eq!(
            String::from_utf16(&units[from as usize..to as usize]).unwrap(),
            "needle"
        );
    }

    #[test]
    fn lists_the_lines_that_match() {
        let body = "Intro\n## Lenses\n- [ ] Buy a **lens**\n```\n# lens cap\n```\n";
        let found = passages(body, "", &asked("lens"), 10);
        let lines: Vec<(usize, &str)> = found.iter().map(|p| (p.line, p.text.as_str())).collect();
        assert_eq!(lines, [(1, "Lenses"), (2, "Buy a lens"), (4, "lens cap")]);
        assert_eq!(found[2].heading.as_deref(), Some("Lenses"));
    }
}
