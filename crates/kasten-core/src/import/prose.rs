//! What is prose in Markdown, and what is code: blocks between fences, `$$`
//! blocks and `code` in a line, which an import never changes.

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
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] != b'`' || (i > 0 && bytes[i - 1] == b'\\') {
            i += 1;
            continue;
        }
        let run = bytes[i..].iter().take_while(|&&b| b == b'`').count();
        let mut j = i + run;
        let mut end = None;
        while j < bytes.len() {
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
            None => i += run,
        }
    }
    spans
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
