//! Where a page is cut when it is split at its headings: each cut is a
//! heading that stands at the top of the page (not in a toggle or a column)
//! with all that is under it.

use std::ops::Range;

use super::blocks::{Kind, Page};
use crate::error::{Error, Result};

/// The most pages one split makes.
pub const MAX_CUTS: usize = 50;

/// One section to become a page.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Cut {
    /// The heading in plain words: the new page's title.
    pub title: String,
    /// The heading as links name it.
    pub heading: String,
    /// The whole section, its heading included.
    pub whole: Range<usize>,
    /// What is under the heading.
    pub under: Range<usize>,
}

/// A heading as a title: links show their words, and the marks go.
fn plain(heading: &str) -> String {
    let mut out = String::new();
    let mut rest = heading;
    while let Some(open) = rest.find("[[") {
        let Some(len) = rest[open + 2..].find("]]") else {
            break;
        };
        out.push_str(rest[..open].trim_end_matches('!'));
        let inner = &rest[open + 2..open + 2 + len];
        out.push_str(inner.rsplit('|').next().unwrap_or(inner));
        rest = &rest[open + 2 + len + 2..];
    }
    out.push_str(rest);
    out.replace("**", "")
        .replace("==", "")
        .replace("~~", "")
        .replace('`', "")
        .trim()
        .to_owned()
}

/// Headings are the same whatever their case and the blanks around them.
pub fn heading_key(heading: &str) -> String {
    heading.trim().trim_start_matches('#').trim().to_lowercase()
}

/// The sections of `body` to become pages: those under the headings named,
/// or every one at `level`, or, with neither, at the highest level that has
/// more than one heading.
pub fn cuts(body: &str, headings: &[String], level: Option<u8>) -> Result<Vec<Cut>> {
    let page = Page::parse(body);
    // Each top-level heading: its level, its words and its bytes.
    let found: Vec<(u8, String, usize, usize)> = page
        .roots
        .iter()
        .map(|at| &page.blocks[*at])
        .filter(|b| b.kind == Kind::Heading)
        .filter_map(|b| {
            let words = b.heading_path.last()?.trim().to_owned();
            Some((b.level?, words, b.at.start, b.at.end))
        })
        .collect();
    if found.is_empty() {
        return Err(Error::Invalid(
            "This page has no headings to split it at".to_owned(),
        ));
    }
    let chosen: Vec<usize> = if headings.is_empty() {
        let level = level.unwrap_or_else(|| usual_level(&found));
        (0..found.len()).filter(|i| found[*i].0 == level).collect()
    } else {
        named(&found, headings)?
    };
    if chosen.is_empty() {
        return Err(Error::Invalid(format!(
            "This page has no heading at that level. Its headings: {}",
            list(&found)
        )));
    }
    if chosen.len() > MAX_CUTS {
        return Err(Error::Invalid(format!(
            "That would make {} pages; one split makes at most {MAX_CUTS}. Name the headings to split at",
            chosen.len()
        )));
    }
    let mut out: Vec<Cut> = Vec::with_capacity(chosen.len());
    for index in chosen {
        let (level, heading, start, under) = &found[index];
        if let Some(last) = out.last().filter(|last| last.whole.end > *start) {
            return Err(Error::Invalid(format!(
                "“{heading}” stands under “{}”, which is split off too. Name one of them",
                last.heading
            )));
        }
        let end = found[index + 1..]
            .iter()
            .find(|next| next.0 <= *level)
            .map_or(body.len(), |next| next.2);
        let title = plain(heading);
        if title.is_empty() {
            return Err(Error::Invalid(
                "A heading with no words cannot become a page's title".to_owned(),
            ));
        }
        out.push(Cut {
            title,
            heading: heading.clone(),
            whole: *start..end,
            under: *under..end,
        });
    }
    Ok(out)
}

/// The highest level with more than one heading, else the highest there is.
fn usual_level(found: &[(u8, String, usize, usize)]) -> u8 {
    let count = |level: u8| found.iter().filter(|h| h.0 == level).count();
    (1..=6)
        .find(|level| count(*level) > 1)
        .or_else(|| found.iter().map(|h| h.0).min())
        .unwrap_or(1)
}

fn list(found: &[(u8, String, usize, usize)]) -> String {
    let names: Vec<String> = found
        .iter()
        .take(20)
        .map(|h| format!("“{}”", h.1))
        .collect();
    names.join(", ")
}

/// The headings `names` name, in the order of the page.
fn named(found: &[(u8, String, usize, usize)], names: &[String]) -> Result<Vec<usize>> {
    let mut out = Vec::new();
    for name in names {
        let key = heading_key(name);
        let at = found
            .iter()
            .position(|h| heading_key(&h.1) == key)
            .ok_or_else(|| {
                Error::Invalid(format!(
                    "This page has no heading “{}”. Its headings: {}",
                    name.trim(),
                    list(found)
                ))
            })?;
        if !out.contains(&at) {
            out.push(at);
        }
    }
    out.sort_unstable();
    Ok(out)
}

/// The headings of `body` in order, each with where it starts.
pub(crate) fn headings_at(body: &str) -> Vec<(String, usize)> {
    Page::parse(body)
        .blocks
        .iter()
        .filter(|b| b.kind == Kind::Heading)
        .filter_map(|b| Some((heading_key(b.heading_path.last()?), b.at.start)))
        .collect()
}

/// The headings of `body` as they are written, each with where it starts.
pub(crate) fn headings_in_order(body: &str) -> Vec<(String, usize)> {
    Page::parse(body)
        .blocks
        .iter()
        .filter(|b| b.kind == Kind::Heading)
        .filter_map(|b| Some((b.heading_path.last()?.clone(), b.at.start)))
        .collect()
}

/// The titles of the sections `body` has between its dividers, as comments
/// name them: the first heading, else the first six words.
pub(crate) fn section_titles(body: &str) -> Vec<String> {
    const WORDS: usize = 6;
    let page = Page::parse(body);
    let mut found: Vec<(String, bool)> = vec![(String::new(), false)];
    for block in page.roots.iter().map(|at| &page.blocks[*at]) {
        if block.kind == Kind::Divider {
            found.push((String::new(), false));
            continue;
        }
        let Some((title, headed)) = found.last_mut().filter(|(_, headed)| !headed) else {
            continue;
        };
        if let (Kind::Heading, Some(words)) = (block.kind, block.heading_path.last()) {
            *title = plain(words);
            *headed = !title.is_empty();
        } else if title.is_empty() {
            let words: Vec<&str> = block.text.split_whitespace().collect();
            *title = words[..words.len().min(WORDS)].join(" ");
            if words.len() > WORDS {
                title.push('…');
            }
        }
    }
    found.into_iter().map(|(title, _)| title).collect()
}

/// The level of the highest heading of `body`, if it has one.
pub(crate) fn top_level(body: &str) -> Option<u8> {
    Page::parse(body)
        .blocks
        .iter()
        .filter_map(|b| b.level)
        .min()
}

#[cfg(test)]
mod tests {
    use super::*;

    const PAGE: &str =
        "Lead.\n\n# All\n\n## One\n\nA\n\n### Deep\n\nB\n\n## **Two** and [[x|y]]\n\nC\n";

    #[test]
    fn a_page_is_cut_at_the_highest_level_it_has_more_than_one_of() {
        let all = cuts(PAGE, &[], None).unwrap();
        let titles: Vec<&str> = all.iter().map(|c| c.title.as_str()).collect();
        assert_eq!(titles, ["One", "Two and y"]);
        assert_eq!(&PAGE[all[0].under.clone()], "\n\nA\n\n### Deep\n\nB\n\n");
        assert_eq!(all[1].whole.end, PAGE.len());
    }

    #[test]
    fn headings_can_be_named_and_one_under_another_is_refused() {
        let deep = cuts(PAGE, &["deep".into()], None).unwrap();
        assert_eq!(&PAGE[deep[0].whole.clone()], "### Deep\n\nB\n\n");
        let nested = cuts(PAGE, &["One".into(), "Deep".into()], None).unwrap_err();
        assert!(
            nested.to_string().contains("stands under “One”"),
            "{nested}"
        );
        let missing = cuts(PAGE, &["Nope".into()], None).unwrap_err();
        assert!(missing.to_string().contains("“One”"), "{missing}");
        assert!(cuts("no headings", &[], None).is_err());
        assert_eq!(
            section_titles(
                "Some words\n\n---\n\nmore\n\n## **Two**\n\n### Three\n\n***\n\n1 2 3 4 5 6 7\n"
            ),
            ["Some words", "Two", "1 2 3 4 5 6…"]
        );
        // A `#` line in code is not a heading.
        assert!(cuts("```\n# no\n```\n", &[], None).is_err());
    }
}
