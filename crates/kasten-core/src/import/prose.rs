//! What is prose in Markdown, and what is code: blocks between fences, `$$`
//! blocks and `code` in a line, which an import never changes.

use std::collections::HashSet;

/// A code block (``` or ~~~, three or more) or a `$$` one that is open.
#[derive(Clone, Copy)]
struct Fence {
    mark: u8,
    count: usize,
    /// In a quote, which ends with it.
    quoted: bool,
}

/// The line without the quote marks and spaces it starts with.
fn unquoted(line: &str) -> &str {
    line.trim_start_matches(['>', ' ', '\t'])
}

/// The line without the bullet or number it starts with.
fn unlisted(line: &str) -> &str {
    let digits = line.bytes().take_while(u8::is_ascii_digit).count();
    let mark = match line.as_bytes().get(digits) {
        Some(b'-' | b'*' | b'+') if digits == 0 => 1,
        Some(b'.' | b')') if digits > 0 => digits + 1,
        _ => return line,
    };
    match line[mark..].strip_prefix([' ', '\t']) {
        Some(rest) => rest.trim_start(),
        None => line,
    }
}

/// The block `line` opens, in a list or a quote as well.
fn opens(line: &str) -> Option<Fence> {
    let start = unquoted(line);
    let quoted = line[..line.len() - start.len()].contains('>');
    let text = unlisted(start).trim_end();
    if text == "$$" {
        return Some(Fence {
            mark: b'$',
            count: 2,
            quoted,
        });
    }
    let mark = *text.as_bytes().first()?;
    if mark != b'`' && mark != b'~' {
        return None;
    }
    let count = text.bytes().take_while(|&b| b == mark).count();
    // ```` ```this``` ```` on one line is code in a line, not a block.
    let block = count >= 3 && !(mark == b'`' && text[count..].contains('`'));
    block.then_some(Fence {
        mark,
        count,
        quoted,
    })
}

/// Whether `line` closes the block.
fn closes(line: &str, open: Fence) -> bool {
    let text = unquoted(line).trim_end();
    text.len() >= open.count && text.bytes().all(|b| b == open.mark)
}

/// The lines, each with whether it is in a code block or a `$$` one.
pub(crate) fn lines(body: &str) -> Vec<(&str, bool)> {
    let mut open: Option<Fence> = None;
    body.split_inclusive('\n')
        .map(|line| {
            // A quote that ends takes its block with it.
            if open.is_some_and(|f| f.quoted && !line.trim_start().starts_with('>')) {
                open = None;
            }
            match open {
                Some(fence) => {
                    if closes(line, fence) {
                        open = None;
                    }
                    (line, true)
                }
                None => {
                    open = opens(line);
                    (line, open.is_some())
                }
            }
        })
        .collect()
}

/// Byte ranges of the line's inline code spans, backticks included.
pub(super) fn code_spans(line: &str) -> Vec<(usize, usize)> {
    let bytes = line.as_bytes();
    let mut spans = Vec::new();
    // How many ticks no later run closes: they are not looked for again.
    let mut never = HashSet::new();
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] != b'`' || (i > 0 && bytes[i - 1] == b'\\') {
            i += 1;
            continue;
        }
        let run = bytes[i..].iter().take_while(|&&b| b == b'`').count();
        let mut j = i + run;
        let mut end = None;
        while j < bytes.len() && !never.contains(&run) {
            if bytes[j] == b'`' {
                let close = bytes[j..].iter().take_while(|&&b| b == b'`').count();
                if close == run {
                    end = Some(j + close);
                    break;
                }
                j += close;
            } else {
                j += 1;
            }
        }
        match end {
            Some(end) => {
                spans.push((i, end));
                i = end;
            }
            None => {
                never.insert(run);
                i += run;
            }
        }
    }
    spans
}

/// Byte ranges of the line that its marks do not reach into, in order: code,
/// where links lead, web addresses, HTML tags, `[[links]]` and `$maths$`.
pub(super) fn kept_whole(line: &str) -> Vec<(usize, usize)> {
    let mut spans = Vec::new();
    let mut code = code_spans(line).into_iter().peekable();
    let mut i = 0;
    while i < line.len() {
        // Code that something kept whole reached into is part of that.
        while code.next_if(|(start, _)| *start < i).is_some() {}
        if let Some(span) = code.next_if(|(start, _)| *start == i) {
            spans.push(span);
            i = span.1;
            continue;
        }
        match whole_from(line, i) {
            Some(end) => {
                spans.push((i, end));
                i = end;
            }
            None => i += line[i..].chars().next().map_or(1, char::len_utf8),
        }
    }
    spans
}

/// The start of `text`, as far as a link's name, a tag or a formula reaches:
/// a line may be megabytes long, and many of them may begin in it.
fn near(text: &str) -> &str {
    &text[..text.floor_char_boundary(4096)]
}

/// Where what starts at `i` and is kept whole ends.
fn whole_from(line: &str, i: usize) -> Option<usize> {
    let rest = &line[i..];
    if rest.starts_with("](") {
        return balanced(near(&rest[1..])).map(|len| i + 1 + len);
    }
    if rest.starts_with("[[") {
        return near(rest).find("]]").map(|at| i + at + 2);
    }
    if let Some(tag) = rest.strip_prefix('<')
        && tag.starts_with(|c: char| c.is_ascii_alphabetic() || c == '/')
    {
        return near(rest).find('>').map(|at| i + at + 1);
    }
    if let Some(inner) = rest.strip_prefix("$$") {
        return near(inner).find("$$").map(|at| i + at + 4);
    }
    if rest.starts_with('$') && !line[..i].ends_with(['\\', '$']) {
        return maths(rest).map(|len| i + len);
    }
    address(line, i)
}

/// How long the `(…)` at the start of `text` is, with those inside it.
fn balanced(text: &str) -> Option<usize> {
    let mut depth = 0usize;
    for (at, c) in text.char_indices() {
        match c {
            '(' => depth += 1,
            ')' => depth -= 1,
            '\n' => return None,
            _ => {}
        }
        if depth == 0 {
            return Some(at + 1);
        }
    }
    None
}

/// How long the `$…$` at the start of `text` is. Both signs touch the maths,
/// and no digit follows, so `$5 and $6` is money.
fn maths(text: &str) -> Option<usize> {
    let inner = near(&text[1..]);
    let inner = inner.split('\n').next().unwrap_or(inner);
    if inner.starts_with(|c: char| c.is_whitespace() || c == '$') {
        return None;
    }
    let mut from = 0;
    while let Some(at) = inner[from..].find('$').map(|at| at + from) {
        let before = &inner[..at];
        let digit = inner[at + 1..].starts_with(|c: char| c.is_ascii_digit());
        if !before.ends_with(|c: char| c.is_whitespace() || c == '\\') && !digit {
            return Some(at + 2);
        }
        from = at + 1;
    }
    None
}

/// The longest name a web address starts with, in bytes.
const LONGEST_SCHEME: usize = 64;

/// Where the web address that starts at `i` ends (`https://…`, `obsidian://…`).
/// Marks and full stops at its very end are the sentence's.
fn address(line: &str, i: usize) -> Option<usize> {
    let rest = &line[i..];
    if !rest.starts_with(|c: char| c.is_ascii_alphabetic())
        || line[..i].ends_with(|c: char| c.is_ascii_alphanumeric())
    {
        return None;
    }
    let name = &rest[..rest.floor_char_boundary(LONGEST_SCHEME)];
    let scheme = name.find(|c: char| !c.is_ascii_alphanumeric() && !"+.-".contains(c))?;
    if scheme < 2 || !rest[scheme..].starts_with("://") {
        return None;
    }
    let end = rest
        .find(|c: char| c.is_whitespace() || "<>\"".contains(c))
        .unwrap_or(rest.len());
    let whole = rest[..end].trim_end_matches(|c: char| "=_^*).,;:!?'".contains(c));
    (whole.len() > scheme + 3).then_some(i + whole.len())
}

/// Where `mark` next stands in `line`, from `from` on, outside `kept`.
pub(super) fn next_mark(
    line: &str,
    mark: &str,
    from: usize,
    kept: &[(usize, usize)],
) -> Option<usize> {
    let mut at = from;
    loop {
        at += line.get(at..)?.find(mark)?;
        let behind = kept[..kept.partition_point(|(start, _)| *start <= at)].last();
        match behind {
            Some(&(_, end)) if at < end => at = end,
            _ => return Some(at),
        }
    }
}

/// `body` with each line outside code blocks as `change` returns it, given
/// the line and what of it is `kept_whole`.
pub(crate) fn map_lines(
    body: &str,
    mut change: impl FnMut(&str, &[(usize, usize)]) -> String,
) -> String {
    lines(body)
        .into_iter()
        .map(|(line, code)| {
            if code {
                line.to_owned()
            } else {
                change(line, &kept_whole(line))
            }
        })
        .collect()
}

/// `body` with each stretch of text outside code blocks and code spans, as
/// `change` returns it.
pub(crate) fn map_prose(body: &str, mut change: impl FnMut(&str) -> String) -> String {
    let mut out = String::with_capacity(body.len());
    for (line, code) in lines(body) {
        if code {
            out.push_str(line);
            continue;
        }
        let mut from = 0;
        for (start, end) in code_spans(line) {
            out.push_str(&change(&line[from..start]));
            out.push_str(&line[start..end]);
            from = end;
        }
        out.push_str(&change(&line[from..]));
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_addresses_links_and_maths_whole() {
        let kept = |line: &str| -> Vec<String> {
            kept_whole(line)
                .into_iter()
                .map(|(start, end)| line[start..end].to_owned())
                .collect()
        };
        assert_eq!(
            kept("[a](https://x.example/?a==b(c)&d) and `x`, https://y.example/__init__.py."),
            [
                "](https://x.example/?a==b(c)&d)",
                "`x`",
                "https://y.example/__init__.py"
            ]
        );
        assert_eq!(kept("==https://y.example/a=="), ["https://y.example/a"]);
        assert_eq!(
            kept("$a ==b== c$ for $5 or $6, [[a==b]] <b class=\"==\">"),
            ["$a ==b== c$", "[[a==b]]", "<b class=\"==\">"]
        );
        assert_eq!(kept("$5 and $6, a < b > c, x://"), Vec::<String>::new());
        assert_eq!(kept("«$é$» ü, $$a ==b==$$"), ["$é$", "$$a ==b==$$"]);
        // A line without end is read once, not once for each sign in it.
        let long = "é $5 http:/x <b [[ `a` ".repeat(20_000);
        assert_eq!(kept(&long).len(), 20_000);
    }
}
