//! `==highlighted==` words, as Obsidian, Logseq and Bear write them (Roam:
//! `^^so^^`), in KastenFlow's yellow highlight, which other Markdown programs
//! show too.

use super::prose::{map_lines, next_mark};

const OPEN: &str = "<span style=\"background-color: yellow\">";
const CLOSE: &str = "</span>";

/// `body` with what stands between two `mark`s highlighted, and how many
/// there were. The marks must touch the words they hold, so `a == b` stays as
/// it is, and one in code, an address or maths is no mark.
pub(crate) fn highlights(body: &str, mark: &str) -> (String, usize) {
    if !body.contains(mark) {
        return (body.to_owned(), 0);
    }
    let mut count = 0;
    let text = map_lines(body, |line, kept| {
        let mut out = String::with_capacity(line.len());
        let mut from = 0;
        while let Some(start) = next_mark(line, mark, from, kept) {
            let words = start + mark.len();
            let end = next_mark(line, mark, words, kept).filter(|&end| {
                let inner = &line[words..end];
                let glued = line[end + mark.len()..].starts_with('=');
                !inner.is_empty()
                    && !inner.starts_with(['=', '^'])
                    && inner.trim() == inner
                    && !glued
            });
            match end {
                Some(end) => {
                    out.push_str(&line[from..start]);
                    out.push_str(OPEN);
                    out.push_str(&line[words..end]);
                    out.push_str(CLOSE);
                    from = end + mark.len();
                    count += 1;
                }
                None => {
                    out.push_str(&line[from..words]);
                    from = words;
                }
            }
        }
        out + &line[from..]
    });
    (text, count)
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

    #[test]
    fn leaves_addresses_maths_and_code_as_they_are() {
        for same in [
            "[site](https://example.com/?a==b&c==d)",
            "https://example.com/?a==b&c==d",
            "$a ==b== c$",
            "`a ==b==`",
            "[[a==b==c]]",
        ] {
            assert_eq!(highlights(same, "=="), (same.to_owned(), 0));
        }
        assert_eq!(
            highlights(
                "==see [site](https://example.com/?a==b) and `x==y`==\n",
                "=="
            )
            .0,
            format!("{OPEN}see [site](https://example.com/?a==b) and `x==y`{CLOSE}\n")
        );
    }
}
