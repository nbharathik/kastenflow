//! The marks a typed line may carry: a to-do's box, a tag, and what is code,
//! a link or a block already, where nothing is a mark.

use super::is_space;

/// `text` behind its spaces, when there is at least one.
fn after_space(text: &str) -> Option<&str> {
    let rest = text.trim_start_matches(is_space);
    (rest.len() < text.len()).then_some(rest)
}

/// How long the box at the start of `line` is, with the spaces around it, when
/// words follow it: `[] `, `[ ] `, `- [ ] `, `* [x] `.
pub(super) fn todo_box(line: &str) -> Option<usize> {
    let start = line.trim_start_matches(is_space);
    let behind = |text: &str, boxes: &[&str]| {
        let rest = boxes.iter().find_map(|mark| text.strip_prefix(mark))?;
        after_space(rest)
            .filter(|words| !words.is_empty())
            .map(|words| line.len() - words.len())
    };
    match start.strip_prefix(['-', '*', '+']).and_then(after_space) {
        Some(item) => behind(item, &["[ ]", "[x]", "[X]", "[]"]),
        None => behind(start, &["[ ]", "[]"]),
    }
}

/// The whole box a to-do has in Markdown, `- [ ] ` with its indent.
pub(crate) fn whole_box(line: &str) -> Option<&str> {
    let item = line
        .trim_start_matches(is_space)
        .strip_prefix(['-', '*', '+'])?;
    let words = [" [ ] ", " [x] ", " [X] "]
        .iter()
        .find_map(|mark| item.strip_prefix(mark))?;
    Some(&line[..line.len() - words.len()])
}

/// `text` without `word` at its start, in any case.
fn without_word<'a>(text: &'a str, word: &str) -> Option<&'a str> {
    let head = text.get(..word.len())?;
    head.eq_ignore_ascii_case(word).then(|| &text[word.len()..])
}

/// How long "todo" or "to-do:" at the start of `line` is, with its spaces.
/// "todo list for the trip" is about a list.
pub(super) fn todo_word(line: &str) -> Option<usize> {
    let start = line.trim_start_matches(is_space);
    let rest = ["todo", "to-do", "to do"].iter().find_map(|word| {
        let rest = without_word(start, word)?;
        match rest.strip_prefix(':') {
            Some(rest) => Some(rest.trim_start_matches(is_space)),
            None if *word != "to do" => after_space(rest),
            None => None,
        }
    })?;
    let about = ["list", "app", "item"].iter().any(|word| {
        let ends = |rest: &str| !rest.starts_with(|c: char| c.is_ascii_alphanumeric() || c == '_');
        without_word(rest, word)
            .is_some_and(|rest| ends(rest) || without_word(rest, "s").is_some_and(ends))
    });
    (!rest.is_empty() && !about).then(|| line.len() - rest.len())
}

/// A line that opens or closes a block of code.
pub(super) fn is_fence(line: &str) -> bool {
    let start = line.trim_start_matches(is_space);
    start.starts_with("```") || start.starts_with("~~~")
}

/// A line that is a list, a quote, a table, a heading or code already.
pub(super) fn is_block(line: &str) -> bool {
    let start = line.trim_start_matches(is_space);
    let spaced = |rest: &str| rest.starts_with(is_space);
    let behind = |mark: char| {
        let rest = start.trim_start_matches(mark);
        (start.len() - rest.len(), spaced(rest))
    };
    let digits = start.trim_start_matches(|c: char| c.is_ascii_digit());
    start.strip_prefix(['-', '*', '+', '>']).is_some_and(spaced)
        || (digits.len() < start.len() && digits.strip_prefix(['.', ')']).is_some_and(spaced))
        || matches!(behind('#'), (1..=6, true))
        || start.starts_with('|')
        || start.starts_with("$$")
        || is_fence(line)
}

/// Where code, math, links and pictures stand in `text`: nothing in them is a mark.
pub(crate) fn closed(text: &str) -> Vec<(usize, usize)> {
    let end_of = |at: usize| -> Option<usize> {
        let rest = &text[at..];
        if let Some(code) = rest.strip_prefix('`') {
            return Some(at + 1 + code.find('`')? + 1);
        }
        if let Some(link) = rest.strip_prefix("[[") {
            let end = link.find(']')?;
            return link[end..].starts_with("]]").then_some(at + 2 + end + 2);
        }
        if let Some(address) = rest.strip_prefix("](") {
            return Some(at + 2 + address.find(')')? + 1);
        }
        let end = rest.strip_prefix('$')?.find('$')?;
        (end > 0).then_some(at + 1 + end + 1)
    };
    let mut found = Vec::new();
    let mut from = 0;
    for (at, _) in text.char_indices() {
        if at < from {
            continue;
        }
        if let Some(end) = end_of(at) {
            found.push((at, end));
            from = end;
        }
    }
    found
}

/// The tag a word is, without its `#` and what closes the sentence behind
/// it; `#12` is a number.
pub(crate) fn tag_of(word: &str) -> Option<&str> {
    let tag = bare(word.strip_prefix('#')?).trim_end_matches('/');
    let fits = |c: char| c.is_alphanumeric() || matches!(c, '_' | '-' | '/');
    let whole = !tag.is_empty() && !tag.starts_with('/') && tag.chars().all(fits);
    (whole && !tag.bytes().all(|b| b.is_ascii_digit())).then_some(tag)
}

/// `words` without the marks that close a sentence behind them.
pub(super) fn bare(words: &str) -> &str {
    words.trim_end_matches(['.', ',', ';', ':', '!', '?', ')'])
}

/// A web address on its own: with its scheme, or starting with `www.`.
pub(super) fn is_address(text: &str) -> bool {
    if text.contains(is_space) {
        return false;
    }
    // A dot in the name of the site, with `least` letters or more behind it.
    let host = |rest: &str, fits: fn(char) -> bool, least: usize| {
        let host = rest.split('/').next().unwrap_or_default();
        host.char_indices().skip(1).any(|(at, c)| {
            let behind = host[at..].chars().skip(1);
            c == '.' && behind.take(least).filter(|c| fits(*c)).count() == least
        })
    };
    ["https://", "http://"]
        .iter()
        .find_map(|scheme| without_word(text, scheme))
        .is_some_and(|rest| host(rest, |_| true, 1))
        || without_word(text, "www.").is_some_and(|rest| host(rest, |c| c.is_ascii_alphabetic(), 2))
}
