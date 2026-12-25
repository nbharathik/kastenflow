//! A page's text as Markdown that shows what the page showed and does
//! nothing more. The vault is read by other Markdown apps too,
//! and some show HTML and follow any link, so text cannot open a link, a tag
//! or a block, links go only to web and mail addresses, and code cannot end
//! its fence early.
//!
//! Most signs need a backslash only beside certain others (`$5 and $10` are
//! prices, `$x$` with code around it is not), which is known once the whole
//! paragraph is there. `text` leaves a stand-in for those, and `line` or
//! `paragraph` settles them.

use super::html::entity;
use super::{is_invisible, one_line, resolve};

/// Stands for a line break inside a paragraph, until spaces are tidied.
pub(super) const BREAK: char = '\u{1}';

/// The edge of a paragraph or another block where only inline text fits, as in
/// a table's cell: its words must not run into those beside it. One break, or
/// none at the start and the end.
pub(super) const EDGE: char = '\u{8}';

/// The signs that wait for the rest of their paragraph, and their stand-ins:
/// control characters, which no text keeps.
const WAITING: [(char, char); 6] = [
    ('\u{2}', '<'),
    ('\u{3}', '&'),
    ('\u{4}', '!'),
    ('\u{5}', '$'),
    ('\u{6}', '~'),
    ('\u{7}', '='),
];

/// Words of the page for a paragraph that is still being put together.
pub(super) fn text(raw: &str) -> String {
    let mut out = String::with_capacity(raw.len());
    for c in raw.chars() {
        if let Some((mark, _)) = WAITING.iter().find(|(_, sign)| *sign == c) {
            out.push(*mark);
        } else if matches!(c, '\\' | '[' | ']' | '`') {
            out.push('\\');
            out.push(c);
        } else if !c.is_control() || c.is_whitespace() {
            out.push(c);
        }
    }
    out
}

/// Words of the page that stand on a line of their own making.
pub(super) fn plain(raw: &str) -> String {
    line(&text(raw))
}

/// The sign at `at`, and whether it is one of the page's words.
fn sign(chars: &[char], at: usize) -> Option<(char, bool)> {
    let c = *chars.get(at)?;
    let waiting = WAITING.iter().find(|(mark, _)| *mark == c);
    Some(waiting.map_or((c, false), |(_, sign)| (*sign, true)))
}

/// Some of the same sign in a row.
struct Run {
    at: usize,
    len: usize,
    /// All of it is the page's words, not Markdown written around them.
    words: bool,
}

fn runs(chars: &[char], wanted: char) -> Vec<Run> {
    let mut out: Vec<Run> = Vec::new();
    for at in 0..chars.len() {
        let Some((_, words)) = sign(chars, at).filter(|(c, _)| *c == wanted) else {
            continue;
        };
        match out.last_mut() {
            Some(last) if last.at + last.len == at => {
                last.len += 1;
                last.words &= words;
            }
            _ => out.push(Run { at, len: 1, words }),
        }
    }
    out
}

/// Notes the dollars that would start maths the page does not have. Maths in
/// the words stays maths, but one that would end inside code or an address
/// takes that apart, and a `$$` line that no other ends takes all below it.
fn dollars(chars: &[char], live: &mut [bool]) {
    if !chars.contains(&'\u{5}') {
        return;
    }
    if chars.contains(&'$') {
        (0..chars.len())
            .filter(|&at| chars[at] == '\u{5}')
            .for_each(|at| live[at] = true);
        return;
    }
    // Each line: where it starts, the dollars there, and whether more than spaces or more dollars follow.
    let mut lines = Vec::new();
    let mut at = 0;
    for line in chars.split(|c| *c == '\n') {
        let len = line.iter().take_while(|c| **c == '\u{5}').count();
        let rest = &line[len..];
        let alone = rest.iter().all(|c| c.is_whitespace());
        lines.push((at, len, alone, len >= 2 && !rest.contains(&'\u{5}')));
        at += line.len() + 1;
    }
    // The longest line of only dollars from each line on.
    let mut longest = vec![0; lines.len() + 1];
    for (i, (_, len, alone, _)) in lines.iter().enumerate().rev() {
        longest[i] = longest[i + 1].max(if *alone { *len } else { 0 });
    }
    let mut i = 0;
    while let Some(&(at, len, _, opens)) = lines.get(i) {
        i += 1;
        if !opens {
            continue;
        }
        if longest[i] >= len {
            while !(lines[i].2 && lines[i].1 >= len) {
                i += 1;
            }
            i += 1;
        } else {
            live[at..at + len].fill(true);
        }
    }
}

/// Notes the tildes that would strike words through.
fn tildes(chars: &[char], live: &mut [bool]) {
    let all = runs(chars, '~');
    let blank = |c: Option<(char, bool)>| c.is_none_or(|(c, _)| c.is_whitespace());
    let letter = |c: Option<(char, bool)>| c.is_some_and(|(c, _)| c.is_alphanumeric());
    let sides = |run: &Run| {
        let before = run.at.checked_sub(1).and_then(|at| sign(chars, at));
        let after = sign(chars, run.at + run.len);
        (
            !blank(after) && (letter(after) || !letter(before)),
            !blank(before) && (letter(before) || !letter(after)),
        )
    };
    let mut note = |run: &Run| {
        for at in run.at..run.at + run.len {
            live[at] |= chars[at] == '\u{6}';
        }
    };
    // Whether one of this length can end a stretch further on, or was opened
    // by the Markdown around the words, which has two.
    let mut ends = [false; 3];
    for run in all.iter().rev().filter(|run| run.len <= 2) {
        let (opens, closes) = sides(run);
        if opens && ends[run.len] {
            note(run);
        }
        ends[run.len] |= closes && (run.words || run.len == 2);
    }
    let mut struck = false;
    for run in &all {
        let (opens, closes) = sides(run);
        if run.len == 2 && run.words && closes && struck {
            note(run);
        }
        struck |= run.len == 2 && !run.words && opens;
        let mixed = !run.words && chars[run.at..run.at + run.len].contains(&'\u{6}');
        if mixed {
            note(run);
        }
    }
}

/// Notes the `==` that would highlight words: two of them that hug what is between.
fn equals(chars: &[char], live: &mut [bool]) {
    let all: Vec<Run> = runs(chars, '=')
        .into_iter()
        .filter(|run| run.words && run.len >= 2)
        .collect();
    let blank = |at: usize| chars.get(at).is_none_or(|c| c.is_whitespace());
    for pair in all.windows(2) {
        let (open, close) = (&pair[0], &pair[1]);
        if open.len == 2 && close.len == 2 && !blank(open.at + 2) && !blank(close.at - 1) {
            live[open.at] = true;
        }
    }
}

/// `text` with every stand-in as its sign, and a backslash before those that
/// would do something here.
pub(super) fn line(text: &str) -> String {
    let chars: Vec<char> = text.chars().collect();
    let mut live = vec![false; chars.len()];
    dollars(&chars, &mut live);
    tildes(&chars, &mut live);
    equals(&chars, &mut live);
    let mut out = String::with_capacity(text.len() + 8);
    for (at, &live) in live.iter().enumerate() {
        let Some((c, words)) = sign(&chars, at) else {
            continue;
        };
        let next = sign(&chars, at + 1);
        let acts = words
            && match c {
                '<' => next
                    .is_some_and(|(n, _)| n.is_ascii_alphabetic() || matches!(n, '/' | '!' | '?')),
                // The words' own bracket has a backslash: this one is a link's.
                '!' => next.is_some_and(|(n, _)| n == '['),
                '&' => {
                    let name: String = (at + 1..=at + 12)
                        .map_while(|i| sign(&chars, i).map(|(c, _)| c))
                        .take_while(|c| *c != ';')
                        .collect();
                    let ends = at + 1 + name.chars().count();
                    chars.get(ends) == Some(&';') && entity(&name).is_some()
                }
                _ => live,
            };
        if acts {
            out.push('\\');
        }
        out.push(c);
    }
    out
}

/// A paragraph with its signs settled, none of its lines the start of a
/// heading, a list, a quote, a table, a rule or a block of code.
pub(super) fn paragraph(text: &str) -> String {
    let settled = line(text);
    let lines: Vec<String> = settled
        .split('\n')
        .map(|line| match starts_block(line) {
            // Three backticks and no other: the first is enough.
            _ if line.trim_end() == "\\`\\`\\`" && settled.matches('`').count() == 3 => {
                format!("\\```{}", &line[line.trim_end().len()..])
            }
            Some(at) => format!("{}\\{}", &line[..at], &line[at..]),
            None => line.to_owned(),
        })
        .collect();
    lines.join("\n")
}

/// Where a backslash keeps `line` from starting a block, if it would.
fn starts_block(line: &str) -> Option<usize> {
    let line = line.trim_end();
    let ends = |at: usize| line[at..].is_empty() || line[at..].starts_with([' ', '\t']);
    let first = line.chars().next()?;
    let digits = line.bytes().take_while(u8::is_ascii_digit).count();
    if (1..10).contains(&digits) {
        let numbered = line[digits..].starts_with(['.', ')']) && ends(digits + 1);
        return numbered.then_some(digits);
    }
    let only = |signs: &str| line.chars().all(|c| signs.contains(c));
    let starts = match first {
        '#' => {
            let level = line.bytes().take_while(|b| *b == b'#').count();
            level <= 6 && ends(level)
        }
        '>' | '|' => true,
        '~' => line.starts_with("~~~"),
        '-' | '+' | '*' | '_' | '=' | ':' => {
            let rule = matches!(first, '-' | '*' | '_')
                && line.chars().all(|c| c == first || c == ' ' || c == '\t')
                && line.chars().filter(|c| *c == first).count() >= 3;
            // Under a line of words, these make it a heading or a table's head.
            let under = only("-") || only("=") || (line.contains('-') && only("-:| \t"));
            rule || under || (matches!(first, '-' | '+' | '*') && ends(1))
        }
        _ => false,
    };
    starts.then_some(0)
}

/// Where a link or image may lead: a web or mail address, made absolute,
/// with the characters that would end it early, or that would mean something
/// to what reads the note, encoded. Anything else, such as `javascript:` or
/// `data:`, leads nowhere.
pub(super) fn target(base: &str, href: &str) -> Option<String> {
    let url = resolve(base, href);
    let lower = url.to_ascii_lowercase();
    if !["https://", "http://", "mailto:"]
        .iter()
        .any(|scheme| lower.starts_with(scheme))
    {
        return None;
    }
    let mut out = String::with_capacity(url.len());
    for c in url.chars() {
        match c {
            '(' | ')' | '<' | '>' | '\\' | '[' | ']' | '`' | '|' => {
                out.push_str(&format!("%{:02X}", c as u32));
            }
            c if c.is_whitespace() || c.is_control() || is_invisible(c) => {
                let mut bytes = [0; 4];
                for byte in c.encode_utf8(&mut bytes).bytes() {
                    out.push_str(&format!("%{byte:02X}"));
                }
            }
            c => out.push(c),
        }
    }
    Some(out)
}

/// Inline code in as many backticks as it needs, so none inside ends it.
pub(super) fn code_span(code: &str) -> String {
    let code: String = code
        .chars()
        .filter(|c| !c.is_control() || c.is_whitespace())
        .collect();
    let code = one_line(&code);
    if code.is_empty() {
        return code;
    }
    let fence = "`".repeat(longest_run(&code) + 1);
    let pad = if code.starts_with('`') || code.ends_with('`') {
        " "
    } else {
        ""
    };
    format!("{fence}{pad}{code}{pad}{fence}")
}

/// A code block fenced by more backticks than it holds in a row, and its
/// language as letters, digits and `+#._-` only. `widget` is no language: the
/// app draws such a block, and a page's code is only shown.
pub(super) fn code_block(code: &str, lang: &str) -> String {
    let code: String = code
        .replace("\r\n", "\n")
        .replace('\r', "\n")
        .chars()
        .filter(|c| !c.is_control() || matches!(c, '\n' | '\t'))
        .collect();
    let fence = "`".repeat((longest_run(&code) + 1).max(3));
    let mut lang: String = lang
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || "+#._-".contains(*c))
        .collect();
    if lang.eq_ignore_ascii_case("widget") {
        lang.clear();
    }
    format!("{fence}{lang}\n{code}\n{fence}")
}

fn longest_run(text: &str) -> usize {
    text.split(|c| c != '`').map(str::len).max().unwrap_or(0)
}
