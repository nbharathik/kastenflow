//! Links that name a file from where the page is (`![](../assets/x.png)`,
//! `<img src="…">`, `[label]: ../y.pdf`), kept going to that file when the
//! text they are in goes to a page in another folder.

use std::ops::Range;

use super::plain::without_code;
use crate::assets::refs::{decoded, has_scheme};
use crate::import::link_path;

/// `text` from the page at `from` as it has to read on the page at `to`.
/// `exists` says whether a vault path is there: what looks like a file and is
/// none (`[x](example.org)`) stays as it is written.
pub(crate) fn from_new_place(
    text: &str,
    from: &str,
    to: &str,
    exists: &dyn Fn(&str) -> bool,
) -> String {
    if folder(from) == folder(to) {
        return text.to_owned();
    }
    let mut out = String::with_capacity(text.len() + 16);
    let mut last = 0;
    for (at, angled) in destinations(&without_code(text)) {
        if let Some(new) = moved(&text[at.clone()], (from, to), angled, exists) {
            out.push_str(&text[last..at.start]);
            out.push_str(&new);
            last = at.end;
        }
    }
    out.push_str(&text[last..]);
    out
}

fn folder(path: &str) -> &str {
    path.rsplit_once('/').map_or("", |(dir, _)| dir)
}

/// The link's new words, when it needs any. In angle brackets blanks are
/// written as they are.
fn moved(
    link: &str,
    (from, to): (&str, &str),
    angled: bool,
    exists: &dyn Fn(&str) -> bool,
) -> Option<String> {
    if link.is_empty() || has_scheme(link) || link.starts_with(['/', '#', '?', '\\']) {
        return None;
    }
    let cut = link.find(['?', '#']).unwrap_or(link.len());
    let (path, rest) = link.split_at(cut);
    let parts = |dir: &str| -> Vec<String> {
        dir.split('/')
            .filter(|p| !p.is_empty())
            .map(|p| if angled { p.to_owned() } else { link_path(p) })
            .collect()
    };
    let mut whole = parts(folder(from));
    for part in path.split('/') {
        match part {
            "" | "." => {}
            ".." => {
                whole.pop()?;
            }
            name => whole.push(name.to_owned()),
        }
    }
    if !path.starts_with('.') && !exists(&decoded(&whole.join("/"))) {
        return None;
    }
    let here = parts(folder(to));
    let shared = here
        .iter()
        .zip(whole.iter().take(whole.len().saturating_sub(1)))
        .take_while(|(a, b)| decoded(a) == decoded(b))
        .count();
    let mut new = "../".repeat(here.len() - shared);
    new.push_str(&whole[shared..].join("/"));
    if path.ends_with('/') && !new.ends_with('/') {
        new.push('/');
    }
    new.push_str(rest);
    (new != link).then_some(new)
}

/// Where the destinations of links, pictures and definitions are in `plain`
/// (text without code), in order, each with whether it is in angle brackets.
fn destinations(plain: &str) -> Vec<(Range<usize>, bool)> {
    let mut out = Vec::new();
    let mut offset = 0;
    for line in plain.split_inclusive('\n') {
        let mut found: Vec<(Range<usize>, bool)> = Vec::new();
        for (at, _) in line.match_indices("](") {
            found.extend(destination(line, at + 2));
        }
        if let Some(at) = definition(line) {
            found.extend(destination(line, at));
        }
        let lower = line.to_ascii_lowercase();
        for name in ["src=", "href="] {
            for (at, _) in lower.match_indices(name) {
                let after = at + name.len();
                let own = lower[..at].ends_with([' ', '\t']) && lower[..at].contains('<');
                let quote = line[after..]
                    .chars()
                    .next()
                    .filter(|c| matches!(c, '"' | '\''));
                if let Some(quote) = quote.filter(|_| own)
                    && let Some(len) = line[after + 1..].find(quote)
                {
                    found.push((after + 1..after + 1 + len, true));
                }
            }
        }
        found.sort_by_key(|(at, _)| at.start);
        let mut end = 0;
        for (at, angled) in found {
            if at.start >= end {
                end = at.end;
                out.push((offset + at.start..offset + at.end, angled));
            }
        }
        offset += line.len();
    }
    out
}

/// The destination that starts at `from`, blanks passed over: in angle
/// brackets, or up to a blank or the bracket that closes the link.
fn destination(line: &str, from: usize) -> Option<(Range<usize>, bool)> {
    let start = from + (line[from..].len() - line[from..].trim_start().len());
    if line[start..].starts_with('<') {
        let len = line[start + 1..].find('>')?;
        return Some((start + 1..start + 1 + len, true));
    }
    let mut depth = 0usize;
    let len = line[start..]
        .find(|c: char| match c {
            '(' => {
                depth += 1;
                false
            }
            ')' if depth == 0 => true,
            ')' => {
                depth -= 1;
                false
            }
            c => c.is_whitespace(),
        })
        .unwrap_or(line.len() - start);
    (len > 0).then_some((start..start + len, false))
}

/// Where the destination of a line `[label]: destination` begins.
fn definition(line: &str) -> Option<usize> {
    let text = line.trim_start_matches(' ');
    let lead = line.len() - text.len();
    let label = text.strip_prefix('[').filter(|l| !l.starts_with('^'))?;
    let end = label.find(']')?;
    (lead <= 3 && end > 0 && label[end + 1..].starts_with(':')).then_some(lead + end + 3)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(text: &str, from: &str, to: &str) -> String {
        from_new_place(text, from, to, &|path| {
            ["library/near.pdf", "assets/a b.png"].contains(&path)
        })
    }

    #[test]
    fn a_file_is_found_from_the_new_folder() {
        let text = "![x](../assets/a%20b.png \"t\") [n](near.pdf#page=2) [![i](<../assets/a b.png>)](../assets/c(1).png)\n<img width=\"3\" src=\"../assets/x.png\">\n[r]: ../assets/x.png\n";
        assert_eq!(
            at(text, "library/p.md", "projects/t/pages/q.md"),
            "![x](../../../assets/a%20b.png \"t\") [n](../../../library/near.pdf#page=2) [![i](<../../../assets/a b.png>)](../../../assets/c(1).png)\n<img width=\"3\" src=\"../../../assets/x.png\">\n[r]: ../../../assets/x.png\n"
        );
        assert_eq!(at(text, "library/p.md", "library/q.md"), text);
        assert_eq!(
            at(
                "![](../../../assets/x.png)",
                "projects/t/pages/q.md",
                "library/p.md"
            ),
            "![](../assets/x.png)"
        );
        assert_eq!(
            at(
                "[o](../cards/o.md)",
                "projects/t/pages/q.md",
                "projects/t/cards/c.md"
            ),
            "[o](o.md)"
        );
    }

    #[test]
    fn what_is_no_file_of_the_vault_stays() {
        let text = "[a](https://x.org/a.png) [b](/assets/x.png) [c](#head) [d](example.org) `[e](../e.png)`\n```\n![](../f.png)\n```\n[^1]: ../g [h](../../../out.png) src=\"near.pdf\"\n";
        assert_eq!(at(text, "library/p.md", "projects/t/pages/q.md"), text);
    }
}
