//! What is no note: boards, decks and diagrams by their titles, and a LaTeX
//! document, which is told once however many files it has.

use std::collections::HashMap;

use super::track::Track;
use super::{Happened, HappenedPage, is_latex, note_agents};
use crate::engine::Kasten;
use crate::engine::boards::project_of;
use crate::error::Result;
use crate::time::Instant;

impl Kasten {
    /// The titles and kinds of the boards, decks and diagrams among `paths`.
    pub(super) fn other_titles<'a>(
        &self,
        paths: impl Iterator<Item = &'a String> + Clone,
    ) -> Result<HashMap<String, (String, &'static str)>> {
        let any = |ext: &str| paths.clone().any(|p| p.ends_with(ext));
        let mut out = HashMap::new();
        if any(".canvas") {
            out.extend(
                self.boards()?
                    .into_iter()
                    .map(|b| (b.path, (b.title, "board"))),
            );
        }
        if any(".deck") {
            out.extend(
                self.decks()?
                    .into_iter()
                    .map(|d| (d.path, (d.title, "deck"))),
            );
        }
        if any(".drawio") {
            out.extend(
                self.diagrams()?
                    .into_iter()
                    .map(|d| (d.path, (d.title, "diagram"))),
            );
        }
        Ok(out)
    }

    /// The folder (ending in `/`), main file and title of each LaTeX document, when `paths` have any.
    pub(super) fn latex_folders<'a>(
        &self,
        mut paths: impl Iterator<Item = &'a String>,
    ) -> Vec<(String, String, String)> {
        if !paths.any(|p| is_latex(p)) || !self.config().plugin_enabled("latex") {
            return Vec::new();
        }
        self.latex_docs()
            .unwrap_or_default()
            .into_iter()
            .map(|d| (format!("{}/", d.folder), d.main_path, d.title))
            .collect()
    }
}

/// A document of several files is told once, with its latest change.
pub(super) fn document(
    doc: &(String, String, String),
    path: &str,
    track: &Track,
    out: &mut Happened,
) {
    let (_, main, title) = doc;
    if track.now.is_none() || track.only_root {
        return;
    }
    note_agents(track, main, out);
    let made = track.was.is_none() && path == main;
    let known = out
        .written
        .iter()
        .position(|p| p.path == *main)
        .map(|at| out.written.remove(at))
        .map(|p| (p, true))
        .or_else(|| {
            let at = out.changed.iter().position(|p| p.path == *main)?;
            Some((out.changed.remove(at), false))
        });
    let (mut page, was_made) = known.unwrap_or_else(|| {
        let page = HappenedPage {
            path: main.clone(),
            title: title.clone(),
            icon: None,
            kind: "latex".to_owned(),
            project: project_of(main),
            at: 0,
            day: String::new(),
            by: "",
            agents: Vec::new(),
            commit: None,
            what: "text",
            words: 0,
        };
        (page, false)
    });
    if track.at >= page.at {
        page.at = track.at;
        page.commit = track.commit.clone();
        page.day = Instant { millis: track.at }.day();
    }
    let person = track.person || matches!(page.by, "you" | "both");
    for agent in &track.agents {
        if !page.agents.contains(agent) {
            page.agents.push(agent.clone());
        }
    }
    page.by = match (person, page.agents.is_empty()) {
        (true, false) => "both",
        (false, false) => "agent",
        _ => "you",
    };
    if made || was_made {
        out.written.push(page);
    } else {
        out.changed.push(page);
    }
}
