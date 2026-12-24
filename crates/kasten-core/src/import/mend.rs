//! What Markdown from Obsidian and the like says in its own way, written so
//! that it works here: highlights, to-dos that are neither open nor done, and
//! links to single blocks (`^id`).

use std::collections::HashSet;

use super::highlight::highlights;
use super::markdown::{Link, rewrite_links};
use super::prose::{lines, map_prose};
use super::warnings::{Warn, Warnings};

/// The text of a note with its highlights and odd to-dos as KastenFlow
/// writes them. Comments (`%% … %%`) stay, and are told of.
pub(crate) fn mended(body: &str, source: &str, warnings: &mut Warnings) -> String {
    let mut marked = 0;
    let mut comments = false;
    let body = map_prose(body, |text| {
        comments |= text.contains("%%");
        if !text.contains("==") {
            return text.to_owned();
        }
        let (text, count) = highlights(text, "==");
        marked += count;
        text
    });
    warnings.add_many(Warn::Highlights, source, marked);
    if comments {
        warnings.add(Warn::Comments, source);
    }
    let mut out = String::with_capacity(body.len());
    let mut odd = 0;
    for (line, code) in lines(&body) {
        match (!code).then(|| checkbox(line)).flatten() {
            Some(new) => {
                odd += 1;
                out.push_str(&new);
            }
            None => out.push_str(line),
        }
    }
    warnings.add_many(Warn::Checkboxes, source, odd);
    out
}

/// `- [/] Paint` as `- [ ] Doing: Paint`, and `- [-] Paint` as a ticked one
/// that was cancelled; None for any other line.
fn checkbox(line: &str) -> Option<String> {
    let item = line.trim_start_matches([' ', '\t', '>']);
    let marker = item.split_once(' ')?.0;
    let numbered = marker
        .strip_suffix(['.', ')'])
        .is_some_and(|n| !n.is_empty() && n.bytes().all(|b| b.is_ascii_digit()));
    if !matches!(marker, "-" | "*" | "+") && !numbered {
        return None;
    }
    let rest = item[marker.len()..].trim_start();
    let (done, word) = match rest.get(..4)? {
        "[/] " => (' ', "Doing"),
        "[-] " => ('x', "Cancelled"),
        _ => return None,
    };
    let lead = &line[..line.len() - rest.len()];
    Some(format!("{lead}[{done}] {word}: {}", &rest[4..]))
}

/// The block ids (`^id`) the links of `body` name, each with the note as
/// the link writes it; empty for a link within the note.
pub(crate) fn linked_blocks(body: &str) -> Vec<(String, String)> {
    let mut out = Vec::new();
    if !body.contains("#^") {
        return out;
    }
    rewrite_links(body, |link| {
        let (target, heading) = match link {
            Link::Wiki {
                target,
                heading: Some(heading),
                ..
            } => (target.as_str(), heading.as_str()),
            Link::Markdown { destination, .. } => destination.split_once('#')?,
            _ => return None,
        };
        if let Some(id) = heading.strip_prefix('^') {
            out.push((target.to_owned(), id.to_lowercase()));
        }
        None
    });
    out
}

/// `^id` at the end of a line, and what stands before it.
fn block_id(line: &str) -> Option<(&str, &str)> {
    let text = line.trim_end();
    let (before, id) = text.rsplit_once('^')?;
    let plain = !id.is_empty() && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-');
    (plain && (before.is_empty() || before.ends_with([' ', '\t']))).then_some((before, id))
}

/// How much of a block a link to it shows.
const SHOWN: usize = 80;

/// A block's words as a link can show them: one line, without marks a link
/// cannot hold, cut at a word.
pub(crate) fn link_words(block: &str) -> String {
    let text = crate::readable::readable(block);
    let plain: String = text
        .chars()
        .map(|c| if matches!(c, '[' | ']' | '|') { ' ' } else { c })
        .collect();
    let plain = plain.split_whitespace().collect::<Vec<_>>().join(" ");
    if plain.chars().count() <= SHOWN {
        return plain;
    }
    let cut: String = plain.chars().take(SHOWN).collect();
    let cut = cut.rsplit_once(' ').map_or(cut.as_str(), |(head, _)| head);
    format!("{cut}…")
}

/// Takes the ids in `wanted` off the ends of the lines they mark, and gives
/// each with its block's words. An id on a line of its own marks what is
/// above it. Any other `^` stays.
pub(crate) fn take_blocks(body: &str, wanted: &HashSet<String>) -> (String, Vec<(String, String)>) {
    let mut out = String::with_capacity(body.len());
    let mut found = Vec::new();
    let mut last = String::new();
    for (line, code) in lines(body) {
        let marked = (!code)
            .then(|| block_id(line))
            .flatten()
            .filter(|(_, id)| wanted.contains(&id.to_lowercase()));
        match marked {
            Some((before, id)) => {
                let words = link_words(before);
                let words = if words.is_empty() {
                    last.clone()
                } else {
                    words
                };
                found.push((id.to_lowercase(), words));
                out.push_str(before.trim_end());
                out.push_str(&line[line.trim_end().len()..]);
            }
            None => out.push_str(line),
        }
        if !line.trim().is_empty() {
            last = link_words(line);
        }
    }
    (out, found)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn says_in_words_what_a_checkbox_cannot() {
        assert_eq!(
            checkbox("  - [/] Paint the *door*\n").as_deref(),
            Some("  - [ ] Doing: Paint the *door*\n")
        );
        assert_eq!(
            checkbox("1. [-] Sell it\n").as_deref(),
            Some("1. [x] Cancelled: Sell it\n")
        );
        for same in [
            "- [ ] a\n",
            "- [x] a\n",
            "- [?] a\n",
            "a [/] b\n",
            "- [/]\n",
        ] {
            assert_eq!(checkbox(same), None, "{same}");
        }
    }

    #[test]
    fn takes_only_the_block_ids_that_are_linked() {
        let wanted = HashSet::from(["abc-1".to_owned(), "tab".to_owned()]);
        let body = "A **thought**. ^abc-1\n\nx = y ^2\n\n| a |\n|---|\n| b |\n\n^tab\n`^abc-1`\n";
        let (out, found) = take_blocks(body, &wanted);
        assert_eq!(
            out,
            "A **thought**.\n\nx = y ^2\n\n| a |\n|---|\n| b |\n\n\n`^abc-1`\n"
        );
        assert_eq!(found[0], ("abc-1".to_owned(), "A thought.".to_owned()));
        assert_eq!(found[1].0, "tab");
    }

    #[test]
    fn finds_links_to_blocks() {
        assert_eq!(
            linked_blocks("See [[Note#^abc]], [[#^Here]] and [[Note#Part]].\n"),
            [
                ("Note".to_owned(), "abc".to_owned()),
                (String::new(), "here".to_owned())
            ]
        );
    }
}
