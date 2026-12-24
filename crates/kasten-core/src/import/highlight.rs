//! `==highlighted==` words, as Obsidian, Logseq and Bear write them (Roam:
//! `^^so^^`), in KastenFlow's yellow highlight, which other Markdown programs
//! show too.

const OPEN: &str = "<span style=\"background-color: yellow\">";
const CLOSE: &str = "</span>";

/// `text` (outside code) with what stands between two `mark`s highlighted,
/// and how many there were. The marks must touch the words they hold, so
/// `a == b` stays as it is.
pub(crate) fn highlights(text: &str, mark: &str) -> (String, usize) {
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    let mut count = 0;
    while let Some(start) = rest.find(mark) {
        let after = &rest[start + mark.len()..];
        let end = after.find(mark).filter(|&end| {
            let inner = &after[..end];
            let glued = after[end + mark.len()..].starts_with('=');
            !inner.is_empty()
                && !inner.starts_with(['=', '^'])
                && inner.trim() == inner
                && !inner.contains('\n')
                && !glued
        });
        match end {
            Some(end) => {
                out.push_str(&rest[..start]);
                out.push_str(OPEN);
                out.push_str(&after[..end]);
                out.push_str(CLOSE);
                rest = &after[end + mark.len()..];
                count += 1;
            }
            None => {
                out.push_str(&rest[..start + mark.len()]);
                rest = after;
            }
        }
    }
    out.push_str(rest);
    (out, count)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn highlights_only_what_the_marks_touch() {
        let (text, count) = highlights("a ==big deal== and a == b == c, ==x", "==");
        assert_eq!(
            text,
            format!("a {OPEN}big deal{CLOSE} and a == b == c, ==x")
        );
        assert_eq!(count, 1);
        assert_eq!(highlights("===\n====\n", "==").1, 0);
    }
}
