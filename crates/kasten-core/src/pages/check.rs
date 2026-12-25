//! What an agent is told after it changed a page: the blocks that are new or
//! different (so it need not read the page again), and what looks wrong with
//! them. A warning never refuses anything: it names something a careful
//! writer would mend.

use std::collections::HashMap;

use serde::Serialize;

use super::blocks::{Block, Kind};
use crate::extract::extract;
use crate::frontmatter::split;

/// A paragraph longer than this (in characters) is hard to read.
const LONG_PARAGRAPH: usize = 1_200;
/// How much of a block's text comes back: its writer knows the rest.
const GLIMPSE: usize = 90;
/// The most blocks and warnings one answer lists.
const MOST_BLOCKS: usize = 12;
const MOST_WARNINGS: usize = 8;

/// A block that is not as it was, with what the next `edit_page` names it by.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Changed {
    pub block: String,
    pub hash: String,
    pub kind: Kind,
    pub text: String,
}

/// What a change did to a page.
#[derive(Debug, Clone, Default, PartialEq, Serialize)]
pub struct Findings {
    /// The first of the blocks that are new or different, in page order.
    pub changed_blocks: Vec<Changed>,
    /// How many more there are.
    #[serde(skip_serializing_if = "is_zero")]
    pub more: usize,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub warnings: Vec<String>,
}

fn is_zero(n: &usize) -> bool {
    *n == 0
}

fn clipped(text: &str, most: usize) -> String {
    let text = text.split_whitespace().collect::<Vec<_>>().join(" ");
    match text.char_indices().nth(most) {
        Some((at, _)) => format!("{}…", text[..at].trim_end()),
        None => text,
    }
}

/// A block that holds others changes whenever one of them does: the ones inside are named instead.
fn holds_others(kind: Kind) -> bool {
    matches!(kind, Kind::Columns | Kind::Column | Kind::Toggle)
}

/// The blocks of `after` that `before` does not have.
fn different<'a>(before: &[Block], after: &'a [Block]) -> Vec<&'a Block> {
    let mut had: HashMap<&str, usize> = HashMap::new();
    for block in before {
        *had.entry(block.bytes.as_str()).or_default() += 1;
    }
    after
        .iter()
        .filter(|block| !holds_others(block.kind))
        .filter(|block| match had.get_mut(block.bytes.as_str()) {
            Some(left) if *left > 0 => {
                *left -= 1;
                false
            }
            _ => true,
        })
        .collect()
}

/// The headings with nothing under them: no text, and no smaller heading.
fn empty_sections(blocks: &[Block]) -> Vec<&Block> {
    blocks
        .iter()
        .enumerate()
        .filter(|(at, block)| {
            block.kind == Kind::Heading
                && blocks
                    .get(at + 1)
                    .is_none_or(|next| next.kind == Kind::Heading && next.level <= block.level)
        })
        .map(|(_, block)| block)
        .collect()
}

/// A heading as a warning names it.
fn heading_text(block: &Block) -> String {
    block
        .heading_path
        .last()
        .cloned()
        .unwrap_or_else(|| block.text.clone())
}

/// What a change to a page did. `before` and `after` are the page's text on
/// either side (none before, for a new page); `why_not` says why a link's
/// target is wrong ("leads nowhere: …"), or nothing when it leads somewhere.
pub fn findings(
    before: Option<&str>,
    after: &str,
    why_not: impl Fn(&str, bool) -> Option<String>,
) -> Findings {
    let was = before.map(super::blocks_of).unwrap_or_default();
    let is = super::blocks_of(after);
    let changed = different(&was, &is);
    let mut warnings = Vec::new();

    let body = split(after).body;
    let page = super::Page::parse(body);
    for block in &changed {
        let id = &block.id;
        // The page as parsed again: the same blocks, with the bytes they cover.
        let Some(own) = page.blocks.iter().find(|b| b.id == *id) else {
            continue;
        };
        let (from, to) = page.range_of(own);
        let source = &body[from..to];
        for link in extract(source).links {
            if let Some(why) = why_not(&link.target, link.embed) {
                warnings.push(format!("{id}: [[{}]] {why}", link.target));
            }
        }
        if block.kind == Kind::Paragraph {
            let long = source.chars().count();
            if long > LONG_PARAGRAPH {
                warnings.push(format!(
                    "{id}: this paragraph has {long} characters. Shorter ones, or a list, read better"
                ));
            }
        }
    }
    let mut above = None;
    for heading in is.iter().filter(|b| b.kind == Kind::Heading) {
        let level = heading.level.unwrap_or(1);
        if let Some(above) = above
            && level > above + 1
            && changed.iter().any(|b| b.id == heading.id)
        {
            warnings.push(format!(
                "{}: “{}” is a level {level} heading under a level {above} one: a level is skipped",
                heading.id,
                heading_text(heading)
            ));
        }
        above = Some(level);
    }
    let were_empty: Vec<String> = empty_sections(&was).into_iter().map(heading_text).collect();
    for heading in empty_sections(&is) {
        let name = heading_text(heading);
        if !were_empty.contains(&name) {
            warnings.push(format!(
                "{}: there is nothing under the heading “{name}”",
                heading.id
            ));
        }
    }
    warnings.truncate(MOST_WARNINGS);
    let more = changed.len().saturating_sub(MOST_BLOCKS);
    Findings {
        changed_blocks: changed
            .into_iter()
            .take(MOST_BLOCKS)
            .map(|b| Changed {
                block: b.id.clone(),
                hash: b.hash.clone(),
                kind: b.kind,
                text: clipped(&b.text, GLIMPSE),
            })
            .collect(),
        more,
        warnings,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn found(before: &str, after: &str) -> Findings {
        findings(Some(before), after, |target, _| {
            (target != "Known").then(|| "leads nowhere".to_owned())
        })
    }

    #[test]
    fn only_the_blocks_that_are_different_come_back_with_their_new_names() {
        let before = "One.\n\nTwo, which is long.\n\nThree.\n";
        let after = "One.\n\nTwo.\n\nThree.\n";
        let found = found(before, after);
        assert_eq!(found.changed_blocks.len(), 1);
        assert_eq!(found.changed_blocks[0].block, "b2");
        assert_eq!(found.changed_blocks[0].text, "Two.");
        assert!(found.warnings.is_empty(), "{:?}", found.warnings);
        // The hash is the one a read gives.
        let read = super::super::blocks_of(after);
        assert_eq!(found.changed_blocks[0].hash, read[1].hash);
    }

    #[test]
    fn a_broken_link_a_skipped_level_an_empty_section_and_a_wall_of_text_are_said() {
        let wall = "word ".repeat(300);
        let after = format!("## A\n\nSee [[Known]] and [[Nowhere]].\n\n#### B\n\n{wall}\n\n## C\n");
        let warnings = found("", &after).warnings.join("\n");
        assert!(warnings.contains("[[Nowhere]] leads nowhere"), "{warnings}");
        assert!(!warnings.contains("[[Known]]"), "{warnings}");
        assert!(warnings.contains("a level is skipped"), "{warnings}");
        assert!(warnings.contains("characters"), "{warnings}");
        assert!(
            warnings.contains("nothing under the heading “C”"),
            "{warnings}"
        );
    }

    #[test]
    fn what_was_wrong_before_and_was_not_touched_is_not_said_again() {
        let before = "See [[Nowhere]].\n\n## Empty\n\n## Last\n\nText.\n";
        let after = "See [[Nowhere]].\n\n## Empty\n\n## Last\n\nMore.\n";
        assert_eq!(found(before, after).warnings, Vec::<String>::new());
    }
}
