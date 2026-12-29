//! The page an import of a bundle leaves in its project, as every import does when there
//! is something to tell: what was settled because the vault had the same thing already,
//! what reads differently here, and what the bundle did not hold.

use std::collections::HashSet;

use super::places::Move;
use crate::id::ulid_at;
use crate::import::{ImportSummary, clean_title, in_words, plural, report_text};
use crate::slug::slugify;
use crate::time::Instant;

/// The report's path and text; none when everything came in as it was. `moves` are the
/// files that come in, whose names it leaves alone.
pub(super) fn page(
    summary: &ImportSummary,
    slug: &str,
    moves: &[Move],
    now: Instant,
) -> Option<(String, String)> {
    let settled: Vec<String> = summary
        .conflicts
        .iter()
        .map(|c| format!("`{}`: {}.", c.what.replace('`', "'"), c.resolution))
        .collect();
    let sections = [
        ("What your vault had already", &settled),
        ("What did not come across as it was", &summary.warnings),
        ("What reads differently here", &summary.changes),
    ];
    if sections.iter().all(|(_, lines)| lines.is_empty()) {
        return None;
    }
    let counts: Vec<String> = [
        (summary.notes, "page", "pages"),
        (summary.boards, "whiteboard", "whiteboards"),
        (summary.files, "file", "files"),
        (summary.tags, "tag", "tags"),
    ]
    .into_iter()
    .filter(|(n, _, _)| *n > 0)
    .map(|(n, one, many)| plural(n, one, many))
    .collect();
    let mut body = format!(
        "What came from {} “{}” on {}: {}. The folder itself was not changed.\n",
        summary.kind.with_article(),
        summary.project.replace(['[', ']'], ""),
        now.day(),
        in_words(&counts),
    );
    for (heading, lines) in sections {
        if !lines.is_empty() {
            body.push_str(&format!("\n## {heading}\n\n"));
            for line in lines {
                body.push_str(&format!("- {line}\n"));
            }
        }
    }
    let title = clean_title(&format!("Import report: {}", summary.project));
    let taken: HashSet<String> = moves.iter().map(|m| m.to.to_lowercase()).collect();
    let stem = format!("projects/{slug}/pages/{}", slugify(&title));
    let path = std::iter::once(format!("{stem}.md"))
        .chain((2..).map(|n| format!("{stem}-{n}.md")))
        .find(|path| !taken.contains(&path.to_lowercase()))?;
    let text = report_text(&title, &ulid_at(now.millis), &now.stamp(), &body);
    Some((path, text))
}
