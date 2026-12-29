//! Markdown with its code blanked out, byte for byte in the same places, for
//! the scans that look for links and footnotes line by line.

use crate::extract::fence_after;

/// `text` with every byte of code (fences, code spans) as a blank.
pub(super) fn without_code(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut fence = None;
    for raw in text.split_inclusive('\n') {
        let line = raw.trim_end_matches(['\n', '\r']);
        // A fence in a list or a quote is indented as deep as that is.
        let inner = line.trim_start_matches([' ', '\t', '>']);
        let (after, marker) = fence_after(fence, inner);
        fence = after;
        if marker || fence.is_some() {
            out.push_str(&" ".repeat(line.len()));
        } else {
            blank_spans(line, &mut out);
        }
        out.push_str(&raw[line.len()..]);
    }
    out
}

/// A code span ends at the next run of as many backticks as began it; a run
/// with no such end is text.
fn blank_spans(line: &str, out: &mut String) {
    let run = |at: usize| line[at..].bytes().take_while(|b| *b == b'`').count();
    let mut i = 0;
    while let Some(open) = line[i..].find('`').map(|n| i + n) {
        let width = run(open);
        let mut at = open + width;
        let mut end = None;
        while let Some(next) = line[at..].find('`').map(|n| at + n) {
            at = next + run(next);
            if at - next == width {
                end = Some(at);
                break;
            }
        }
        let stop = end.unwrap_or(open + width);
        out.push_str(&line[i..open]);
        out.push_str(&match end {
            Some(end) => " ".repeat(end - open),
            None => line[open..stop].to_owned(),
        });
        i = stop;
    }
    out.push_str(&line[i..]);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn code_is_blanked_and_every_byte_stays_where_it_is() {
        let text = "a `[x]` ``b ` c`` ` d\r\n> ```\n> é\n> ```\nz";
        let plain = without_code(text);
        assert_eq!(plain.len(), text.len());
        assert_eq!(plain.split("\r\n").next().unwrap(), "a                 ` d");
        assert!(!plain.contains('é') && plain.ends_with("\nz"));
    }
}
