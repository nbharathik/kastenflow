//! The note a person adds to what they keep from the web: their own words,
//! written above the page's. It comes in a field of its own and is never
//! read out of the page, so nothing a page holds can pass for it.
//!
//! It is Markdown, understood like a thought typed anywhere else ("read again
//! tomorrow #work" is a to-do with a day and a tag). What it opens it also
//! closes: a code fence or an HTML comment left open would take the page's
//! text below into it.

use super::address::extra_tags;
use crate::error::{Error, Result};
use crate::thought::{self, Reading};
use crate::time::Instant;

/// The longest note, in characters.
pub const MAX_NOTE: usize = 2000;
/// The most tags a card takes from its note; more of them stay words.
const MAX_TAGS: usize = 8;

/// A person's own words on what they keep.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct OwnWords {
    pub text: String,
    /// When they were written, on the person's clock (`2026-12-25T10:00`):
    /// a clip can wait for days, and its "tomorrow" is the day after it was
    /// made. The moment it is kept when none is given.
    pub written: Option<String>,
}

/// A note as it is written.
#[derive(Debug, Default, PartialEq, Eq)]
pub(super) struct Understood {
    pub markdown: String,
    /// The tags for the card, without `#`.
    pub tags: Vec<String>,
}

impl OwnWords {
    /// What the note says; none when it is blank. `card` says that there is a
    /// card to put its tags on: without one they all stay in the text.
    pub(super) fn read(&self, now: Instant, card: bool) -> Result<Option<Understood>> {
        if self.text.chars().count() > MAX_NOTE {
            return Err(Error::Invalid(format!(
                "That note is too long: up to {MAX_NOTE} characters fit"
            )));
        }
        let text: String = self
            .text
            .replace("\r\n", "\n")
            .replace('\r', "\n")
            .chars()
            .filter(|c| !c.is_control() || matches!(c, '\n' | '\t'))
            .collect();
        let text = text.trim();
        if text.is_empty() {
            return Ok(None);
        }
        // No projects: `>name` stays words, as the popup asks for the place.
        let mut reading = Reading::at(now);
        if let Some(moment) = &self.written {
            (reading.today, reading.clock) = day_and_clock(moment)?;
        }
        let found = thought::read(text, &reading);
        let fits = |tag: &String| extra_tags(std::slice::from_ref(tag)).is_ok();
        let mut tags = Vec::new();
        for tag in found.tags {
            if card && tags.len() < MAX_TAGS && fits(&tag) {
                tags.push(tag);
            } else {
                reading.off.insert(format!("tag:{}", tag.to_lowercase()));
            }
        }
        // A tag at the end of a note is taken out of its text. One that the
        // card does not get is left there, or it would be gone.
        let markdown = if reading.off.is_empty() {
            found.markdown
        } else {
            thought::read(text, &reading).markdown
        };
        Ok(Some(Understood {
            markdown: closed(&markdown),
            tags,
        }))
    }
}

/// `2026-12-25T10:00` as its day and its time.
fn day_and_clock(moment: &str) -> Result<(String, String)> {
    let number = |text: &str, most: u8| {
        text.len() == 2
            && text.bytes().all(|b| b.is_ascii_digit())
            && text.parse::<u8>().is_ok_and(|n| n <= most)
    };
    moment
        .split_once('T')
        .filter(|(day, clock)| {
            crate::dates::is_real_day(day)
                && clock
                    .split_once(':')
                    .is_some_and(|(hour, minute)| number(hour, 23) && number(minute, 59))
        })
        .map(|(day, clock)| (day.to_owned(), clock.to_owned()))
        .ok_or_else(|| Error::Invalid("That note does not say when it was written".to_owned()))
}

/// `markdown` with nothing left open at its end: a fence or a block of maths
/// that never closes is shown as the signs it is, and so is an HTML tag.
/// Links, lists, code and the rest stay as they were typed.
fn closed(markdown: &str) -> String {
    let lines: Vec<&str> = markdown.split('\n').collect();
    let mut out: Vec<String> = Vec::with_capacity(lines.len());
    let mut at = 0;
    while at < lines.len() {
        let line = lines[at];
        let Some(open) = opening(line) else {
            out.push(no_tags(line));
            at += 1;
            continue;
        };
        if let Some(end) = (at + 1..lines.len()).find(|&i| closes(lines[i], open)) {
            out.extend(lines[at..=end].iter().map(|l| (*l).to_owned()));
            at = end + 1;
        } else {
            let start = line.trim_start();
            let indent = &line[..line.len() - start.len()];
            let (signs, rest) = start.split_at(open.len());
            let signs: String = signs.chars().flat_map(|c| ['\\', c]).collect();
            out.push(format!("{indent}{signs}{}", no_tags(rest)));
            at += 1;
        }
    }
    out.join("\n")
}

/// The signs that open a block on `line` which goes on until it is closed.
fn opening(line: &str) -> Option<&str> {
    let start = line.trim_start_matches(' ');
    if line.len() - start.len() > 3 {
        return None;
    }
    let sign = start.chars().next()?;
    let run = start.len() - start.trim_start_matches(sign).len();
    let (signs, rest) = start.split_at(run);
    match sign {
        '`' if run >= 3 && !rest.contains('`') => Some(signs),
        '~' if run >= 3 => Some(signs),
        '$' if run == 2 && !rest.contains("$$") => Some(signs),
        _ => None,
    }
}

fn closes(line: &str, open: &str) -> bool {
    let line = line.trim();
    if open == "$$" {
        return line.ends_with("$$");
    }
    line.len() >= open.len() && line.chars().all(|c| open.starts_with(c))
}

/// `line` with a backslash before each `<` that could open a tag or a
/// comment; code, addresses in `<...>` and what is escaped already stay.
fn no_tags(line: &str) -> String {
    let mut out = String::with_capacity(line.len());
    let mut rest = line;
    while let Some(c) = rest.chars().next() {
        let whole = match c {
            '\\' => 1 + rest[1..].chars().next().map_or(0, char::len_utf8),
            '`' => code_span(rest),
            '<' => web_address(rest).unwrap_or_else(|| {
                if rest[1..].starts_with(|n: char| n.is_ascii_alphabetic() || "/!?".contains(n)) {
                    out.push('\\');
                }
                1
            }),
            _ => c.len_utf8(),
        };
        out.push_str(&rest[..whole]);
        rest = &rest[whole..];
    }
    out
}

/// The length of the code that starts `text`, or of its backticks when
/// nothing closes them on the line.
fn code_span(text: &str) -> usize {
    let run = |text: &str| text.len() - text.trim_start_matches('`').len();
    let ticks = run(text);
    let mut at = ticks;
    while let Some(next) = text[at..].find('`') {
        at += next;
        let more = run(&text[at..]);
        at += more;
        if more == ticks {
            return at;
        }
    }
    ticks
}

/// The length of the `<https://…>` that starts `text`.
fn web_address(text: &str) -> Option<usize> {
    let end = text.find('>')?;
    let inside = &text[1..end];
    let web = inside.starts_with("https://") || inside.starts_with("http://");
    (web && !inside.contains(|c: char| c == '<' || c.is_whitespace())).then_some(end + 1)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn read(text: &str, card: bool) -> Understood {
        let note = OwnWords {
            text: text.to_owned(),
            written: Some("2026-12-25T10:00".to_owned()),
        };
        note.read(Instant { millis: 0 }, card).unwrap().unwrap()
    }

    #[test]
    fn a_note_is_read_as_a_thought_on_the_day_it_was_written() {
        let note = read("read again tomorrow #work", true);
        assert_eq!(note.markdown, "- [ ] read again @2026-12-26 #work");
        assert_eq!(note.tags, ["work"]);
        // The popup has its own field for the place.
        assert_eq!(read("for >trip", true).markdown, "for >trip");
    }

    #[test]
    fn a_tag_the_card_does_not_get_stays_in_the_text() {
        let kept = read("Good on sleep #health", true);
        assert_eq!(kept.markdown, "Good on sleep");
        assert_eq!(kept.tags, ["health"]);
        let quoted = read("Good on sleep #health", false);
        assert_eq!(quoted.markdown, "Good on sleep #health");
        assert!(quoted.tags.is_empty());
        let long = "x".repeat(60);
        let many: String = (0..10).map(|n| format!(" #t{n}")).collect();
        let odd = read(&format!("Much #{long}{many}"), true);
        assert_eq!(odd.tags.len(), MAX_TAGS);
        for word in [long.as_str(), "#t8", "#t9"] {
            assert!(odd.markdown.contains(word), "{}", odd.markdown);
        }
    }

    #[test]
    fn nothing_is_left_open_for_the_page_to_fall_into() {
        for (typed, written) in [
            ("a\n```js\nb", "a\n\\`\\`\\`js\nb"),
            ("a\n~~~\n<b>", "a\n\\~\\~\\~\n\\<b>"),
            ("$$\nx", "\\$\\$\nx"),
            ("why <!-- not", "why \\<!-- not"),
            ("<script>x", "\\<script>x"),
            // What closes itself, or opens nothing, is as it was typed.
            ("```\n<b>\n```", "```\n<b>\n```"),
            ("$$\nx<y\n$$", "$$\nx<y\n$$"),
            ("1 < 2 <3 `<b>`", "1 < 2 <3 `<b>`"),
            ("see <https://example.com/a>", "see <https://example.com/a>"),
            ("\\<b> [[Page]] **x**", "\\<b> [[Page]] **x**"),
            ("é \\", "é \\"),
        ] {
            assert_eq!(closed(typed), written, "{typed}");
        }
    }

    #[test]
    fn a_blank_note_is_none_and_one_that_is_too_long_or_undated_is_refused() {
        let now = Instant { millis: 0 };
        let note = |text: &str, written: Option<&str>| OwnWords {
            text: text.to_owned(),
            written: written.map(str::to_owned),
        };
        assert_eq!(note(" \n\u{0}", None).read(now, true).unwrap(), None);
        assert!(note(&"é".repeat(MAX_NOTE), None).read(now, true).is_ok());
        assert!(
            note(&"é".repeat(MAX_NOTE + 1), None)
                .read(now, true)
                .is_err()
        );
        for odd in [
            "",
            "2026-12-25",
            "2026-02-30T10:00",
            "2026-12-25T24:00",
            "2026-12-25T1:00",
        ] {
            assert!(note("a", Some(odd)).read(now, true).is_err(), "{odd}");
        }
    }
}
