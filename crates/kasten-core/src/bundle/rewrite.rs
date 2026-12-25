//! Rewriting the text of files that come in from a bundle, so that what refers to a note,
//! a file or a key keeps referring to it after a name that was taken was settled. Each
//! function changes only what it is given. Paths in pages, boards and decks that come in
//! follow by the rules of `trash::naming`, which leave web addresses and code alone.

use crate::import::link_path;

/// Whether a character continues a name: a path `assets/fig.png` is not the start
/// of `assets/fig.png-old`, nor the end of `myassets/fig.png`.
fn continues(c: char) -> bool {
    c.is_alphanumeric() || matches!(c, '-' | '_')
}

/// `text` with `new` written for `old` wherever `old` is a whole path: not in the middle
/// of a longer name.
fn replace_paths(text: &str, old: &str, new: &str) -> String {
    if old.is_empty() || old == new {
        return text.to_owned();
    }
    let mut out = String::with_capacity(text.len());
    let mut copied = 0;
    let mut from = 0;
    while let Some(found) = text[from..].find(old) {
        let start = from + found;
        let end = start + old.len();
        from = end;
        let before = text[..start].chars().next_back();
        let after = text[end..].chars().next();
        let after_ok = match after {
            None => true,
            Some('.') => !text[end + 1..]
                .chars()
                .next()
                .is_some_and(char::is_alphanumeric),
            Some(c) => !continues(c) && c != '%',
        };
        if before.is_some_and(|c| continues(c) || c == '.') || !after_ok {
            continue;
        }
        out.push_str(&text[copied..start]);
        out.push_str(new);
        copied = end;
    }
    out.push_str(&text[copied..]);
    out
}

/// `text` with every `old` id written as its `new` one.
pub fn ids(text: &str, pairs: &[(String, String)]) -> String {
    let mut out = text.to_owned();
    for (old, new) in pairs {
        if out.contains(old.as_str()) {
            out = out.replace(old.as_str(), new);
        }
    }
    out
}

/// `text` with the whole path `old` written as `new`, plain and with percent codes.
fn path(text: &str, old: &str, new: &str) -> String {
    let plain = replace_paths(text, old, new);
    replace_paths(&plain, &link_path(old), &link_path(new))
}

/// `text` with the file `old` (a vault path) written as `new` wherever its path stands; a
/// note's also without its ending, as `[[path]]` writes it. A title or a bare name does not
/// say where a file is, and stays.
pub fn moved(text: &str, old: &str, new: &str) -> String {
    let out = path(text, old, new);
    match (old.strip_suffix(".md"), new.strip_suffix(".md")) {
        (Some(old), Some(new)) => path(&out, old, new),
        _ => out,
    }
}

/// `text` with `new` written for the bare file name `old` in `[[name]]` and `![[name|size]]`.
pub fn named(text: &str, old: &str, new: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut copied = 0;
    let mut from = 0;
    let open = format!("[[{old}");
    while let Some(found) = text[from..].find(&open) {
        let start = from + found;
        let end = start + open.len();
        from = end;
        if !matches!(text[end..].chars().next(), Some(']' | '|' | '#' | '\\')) {
            continue;
        }
        out.push_str(&text[copied..start]);
        out.push_str(&format!("[[{new}"));
        copied = end;
    }
    out.push_str(&text[copied..]);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_file_is_renamed_as_a_path_and_a_note_without_its_ending_too() {
        let text = "![](../../assets/fig.png) \"assets/fig.png\" assets/fig.png.bak assets/fig.pngs myassets/fig.png";
        assert_eq!(
            moved(text, "assets/fig.png", "assets/fig-2.png"),
            "![](../../assets/fig-2.png) \"assets/fig-2.png\" assets/fig.png.bak assets/fig.pngs myassets/fig.png"
        );
        assert_eq!(
            moved(
                "[[a/my plan]] [b](../a/my%20plan.md) [[a/my plan-2]]",
                "a/my plan.md",
                "b/plan.md"
            ),
            "[[b/plan]] [b](../b/plan.md) [[a/my plan-2]]"
        );
    }

    #[test]
    fn a_bare_name_is_renamed_in_wiki_links() {
        assert_eq!(
            named(
                "![[fig.png]] ![[fig.png|300]] [[fig.png#x]] [[fig.png.old]] fig.png",
                "fig.png",
                "fig-2.png"
            ),
            "![[fig-2.png]] ![[fig-2.png|300]] [[fig-2.png#x]] [[fig.png.old]] fig.png"
        );
    }

    #[test]
    fn ids_are_replaced_wherever_they_stand() {
        let pairs = vec![("01AAAA".to_owned(), "01BBBB".to_owned())];
        assert_eq!(
            ids("id: 01AAAA\nparent: 01AAAA\n", &pairs),
            "id: 01BBBB\nparent: 01BBBB\n"
        );
        assert_eq!(ids("nothing", &pairs), "nothing");
    }
}
