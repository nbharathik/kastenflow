//! Pages begun and left: made in the last month with a few words at most,
//! and not touched since the day before.

use std::collections::HashSet;

use super::HappenedPage;
use crate::days::{add_days, day_of};
use crate::engine::Kasten;
use crate::engine::boards::project_of;
use crate::note::NoteMeta;
use crate::time::Instant;

/// How far back a page counts as begun lately, and how many are told.
const DAYS: i64 = 30;
const MOST: usize = 20;
/// Up to this many words a page is a beginning.
const FEW: u32 = 12;

/// The day a note was last worked on.
fn touched(note: &NoteMeta) -> String {
    note.updated.as_deref().and_then(day_of).unwrap_or_else(|| {
        Instant {
            millis: note.modified,
        }
        .day()
    })
}

/// Pictures, embeds, tables and code say something without a word.
fn holds_more(body: &str) -> bool {
    ["![", "```", "|", "<", "$$"]
        .iter()
        .any(|mark| body.contains(mark))
}

impl Kasten {
    pub(super) fn begun(
        &self,
        notes: &[NoteMeta],
        to: &str,
        project: Option<&str>,
    ) -> Vec<HappenedPage> {
        let first = add_days(to, -DAYS);
        let parents: HashSet<&str> = notes.iter().filter_map(|n| n.parent.as_deref()).collect();
        let mut found: Vec<(String, &NoteMeta)> = notes
            .iter()
            .filter(|n| {
                n.kind == "page"
                    && n.words <= FEW
                    && n.tags.is_empty()
                    && n.props.as_object().is_none_or(|p| p.is_empty())
                    && project.is_none_or(|p| project_of(&n.path).is_some_and(|of| of == p))
                    && !n.id.as_deref().is_some_and(|id| parents.contains(id))
            })
            .filter(|n| {
                n.created
                    .as_deref()
                    .and_then(day_of)
                    .is_some_and(|day| day >= first && day.as_str() <= to)
            })
            .map(|n| (touched(n), n))
            .filter(|(day, _)| day.as_str() < to)
            .collect();
        found.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| a.1.path.cmp(&b.1.path)));
        found
            .into_iter()
            .filter(|(_, n)| {
                self.vault
                    .read(&n.path)
                    .is_ok_and(|f| !holds_more(crate::frontmatter::split(&f.text).body))
            })
            .take(MOST)
            .map(|(day, n)| HappenedPage {
                path: n.path.clone(),
                title: n.title.clone(),
                icon: n.icon.clone(),
                kind: n.kind.clone(),
                project: project_of(&n.path),
                at: n.modified,
                day,
                by: "you",
                agents: Vec::new(),
                commit: None,
                what: "text",
                words: n.words,
            })
            .collect()
    }
}
