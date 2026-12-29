//! What happened in the vault between two days, for the reviews and for
//! agents: pages written and changed, journal days, to-dos done, projects
//! moved on and what agents did. It is read from the history, commit by
//! commit, so it says who did what and on which day; what a person typed that
//! waits for its entry counts too. Only the net of it is told: a change taken
//! back, or a page that ends as it began, did not happen. Where the history
//! cannot say (a vault without one, or its first entry, which holds whatever
//! was there), the days the notes themselves name are used. Nothing is
//! written.

mod begun;
mod moves;
mod others;
mod own_days;
mod shapes;
mod sum;
mod ticks;
mod track;

use std::collections::HashMap;

use serde_json::Value;

use self::others::document;
use self::own_days::by_its_days;
pub use self::shapes::{Happened, HappenedAgent, HappenedPage, HappenedProject, HappenedTodo};
use self::track::{Held, Track, Tracks, is_markdown};
use super::Kasten;
use super::boards::project_of;
use crate::days::{add_days, day_of};
use crate::error::{Error, Result};
use crate::note::NoteMeta;
use crate::time::{Instant, start_of_day, today};

/// Days a week looks back over, today among them.
const WEEK: i64 = 7;

/// Kinds of note that are no work of these days: forms, and talks kept.
const NOT_TOLD: [&str; 3] = ["template", "chat", "asset"];

/// Whether what happens to the file at `path` is told at all.
fn counts(path: &str) -> bool {
    let path = path
        .strip_prefix(".trash/")
        .and_then(|rest| rest.split_once('/'))
        .map_or(path, |(_, was)| was);
    super::digest::is_a_note(path)
        && !path.starts_with("templates/")
        && (is_markdown(path)
            || [".canvas", ".deck", ".drawio"]
                .iter()
                .any(|e| path.ends_with(e))
            || is_latex(path))
}

fn is_latex(path: &str) -> bool {
    path.ends_with(".tex")
}

/// What is known of a thing besides its history.
struct Known {
    title: String,
    icon: Option<String>,
    kind: String,
    words: u32,
}

struct Days<'a> {
    from: &'a str,
    to: &'a str,
}

impl Days<'_> {
    fn hold(&self, day: &str) -> bool {
        day >= self.from && day <= self.to
    }
}

impl Kasten {
    /// What happened from `since` to `to` (today when none is given), both
    /// days included, in the vault or in one project (its folder's name or
    /// its title). `since` is `day` (that last day), `week` (seven days, the
    /// last among them), `review` (from the day of the project's last review;
    /// a week where there was none) or a day, `YYYY-MM-DD`. A day is a day on
    /// the person's clock.
    pub fn happened(
        &self,
        since: &str,
        to: Option<&str>,
        project: Option<&str>,
    ) -> Result<Happened> {
        let project = match project.map(str::trim).filter(|p| !p.is_empty()) {
            Some(name) => Some(crate::project_names::project_folder_in(&self.vault, name)?),
            None => None,
        };
        let to = match to {
            Some(day) => day_of(day).ok_or_else(|| Error::Invalid(format!("Not a day: {day}")))?,
            None => today(),
        };
        let from = self.first_day(since, &to, project.as_deref())?;
        if from > to {
            return Err(Error::Invalid(format!("{from} is after {to}")));
        }
        let notes = self.list()?;
        let days = Days {
            from: &from,
            to: &to,
        };
        let mut out = Happened {
            project,
            history: self.history.get().is_some(),
            ..Happened::default()
        };
        self.read_history(&days, &notes, &mut out)?;
        if !out.history {
            for note in &notes {
                if in_project(&note.path, &out.project) {
                    by_its_days(note, &days, &mut out);
                }
            }
        }
        out.begun = self.begun(&notes, &to, out.project.as_deref());
        self.sum_up(&notes, &mut out);
        (out.from, out.to) = (from, to);
        Ok(out)
    }

    fn first_day(&self, since: &str, to: &str, project: Option<&str>) -> Result<String> {
        let week = || add_days(to, 1 - WEEK);
        match since.trim() {
            "day" | "today" => Ok(to.to_owned()),
            "week" => Ok(week()),
            "review" => Ok(project
                .and_then(|folder| {
                    let page = self
                        .vault
                        .read(&format!("projects/{folder}/_project.md"))
                        .ok()?;
                    day_of(page.meta.props.get("last_review")?.as_str()?)
                })
                .filter(|day| day.as_str() <= to)
                .unwrap_or_else(week)),
            day if crate::dates::is_real_day(day) => Ok(day.to_owned()),
            other => Err(Error::Invalid(format!(
                "Not a time to look back over: “{other}”. Say day, week, review (since a project's last review) or a first day such as 2026-10-05."
            ))),
        }
    }

    fn read_history(&self, days: &Days, notes: &[NoteMeta], out: &mut Happened) -> Result<()> {
        let Some(history) = self.history.get() else {
            return Ok(());
        };
        let start = |day: &str| start_of_day(day).map_or(0, |i| i.millis);
        let (since, until) = (start(days.from), start(&add_days(days.to, 1)));
        let under = out.project.as_ref().map(|p| format!("projects/{p}"));
        let mut tracks = Tracks::new(history);
        tracks.follow(&history.span(since, until, under.as_deref())?)?;
        // Each lock is taken and let go on its own line.
        let edits = self.state().edits.clone();
        for (path, at) in edits {
            if (since..until).contains(&at)
                && counts(&path)
                && let Ok(text) = std::fs::read_to_string(self.vault.root().join(&path))
            {
                tracks.waiting(&path, text, at)?;
            }
        }
        let by_path: HashMap<&str, &NoteMeta> =
            notes.iter().map(|n| (n.path.as_str(), n)).collect();
        let others = self.other_titles(tracks.files.keys())?;
        let documents = self.latex_folders(tracks.files.keys());
        let mut files: Vec<(String, Track)> =
            std::mem::take(&mut tracks.files).into_iter().collect();
        files.sort_by(|a, b| a.0.cmp(&b.0));
        for (path, track) in files {
            if let Some(from) = path.strip_prefix(".trash/") {
                let was = track.was.as_ref().map(|(path, _)| path.as_str());
                let was = was.or(from.split_once('/').map(|(_, was)| was));
                out.trashed += usize::from(was.is_some_and(|w| in_project(w, &out.project)));
                continue;
            }
            if !in_project(&path, &out.project) {
                continue;
            }
            if is_latex(&path) {
                if let Some(doc) = documents.iter().find(|d| path.starts_with(&d.0)) {
                    document(doc, &path, &track, out);
                }
                continue;
            }
            let note = by_path.get(path.as_str()).copied();
            let known = match (note, others.get(&path)) {
                (Some(n), _) if NOT_TOLD.contains(&n.kind.as_str()) => continue,
                (Some(n), _) => Known {
                    title: n.title.clone(),
                    icon: n.icon.clone(),
                    kind: n.kind.clone(),
                    words: n.words,
                },
                (None, Some((title, kind))) => Known {
                    title: title.clone(),
                    icon: None,
                    kind: (*kind).to_owned(),
                    words: 0,
                },
                // Not there any more, or nothing the app lists.
                (None, None) => continue,
            };
            if track.only_root {
                // The history's first entry holds whatever was there: the note's own days say more.
                if let Some(note) = note {
                    by_its_days(note, days, out);
                }
                continue;
            }
            self.told(&tracks, &path, track, known, note, days, out)?;
        }
        Ok(())
    }

    /// Puts one file that is still there where it belongs.
    #[allow(clippy::too_many_arguments)]
    fn told(
        &self,
        tracks: &Tracks,
        path: &str,
        track: Track,
        known: Known,
        note: Option<&NoteMeta>,
        days: &Days,
        out: &mut Happened,
    ) -> Result<()> {
        let project = project_of(path);
        for tick in &track.ticks {
            out.done.push(HappenedTodo {
                text: if tick.task {
                    known.title.clone()
                } else {
                    tick.text.clone()
                },
                path: path.to_owned(),
                title: known.title.clone(),
                project: project.clone(),
                day: Instant { millis: tick.at }.day(),
                at: tick.at,
                agent: tick.agent.clone(),
                commit: tick.commit.clone(),
                task: tick.task,
            });
        }
        let Some(now) = &track.now else {
            return Ok(());
        };
        let Some(what) = tracks.what(path, &track, now)? else {
            return Ok(());
        };
        if known.kind == "project" {
            let moves = self.moves(tracks, &track, now)?;
            if !moves.is_empty() {
                let folder = project.clone().unwrap_or_default();
                project_in(out, &folder).moves = moves;
            }
            // Its properties are said in words with the project; its text is a page like any other.
            if track.was.is_none() || what == "properties" {
                note_agents(&track, path, out);
                project_in(out, &project.unwrap_or_default());
                return Ok(());
            }
        }
        let mut page = HappenedPage {
            path: path.to_owned(),
            title: known.title,
            icon: known.icon,
            kind: known.kind,
            project,
            at: track.at,
            day: Instant { millis: track.at }.day(),
            by: match (track.person, track.agents.is_empty()) {
                (true, false) => "both",
                (false, false) => "agent",
                _ => "you",
            },
            agents: track.agents.iter().cloned().collect(),
            commit: track.commit.clone(),
            what,
            words: known.words,
        };
        // Moved in from elsewhere in the vault, but made in these days all the same.
        let made = track.was.is_none()
            || note
                .and_then(|n| day_of(n.created.as_deref()?))
                .is_some_and(|day| days.hold(&day) && what != "properties");
        if page.kind == "journal" {
            // Opened, and nothing written in it.
            let blank = page.words == 0
                || matches!((now, track.opened), (Held::Blob(now), Some(opened)) if *now == opened);
            if blank {
                return Ok(());
            }
            if let Some(day) = journal_day(path).filter(|day| days.hold(day)) {
                note_agents(&track, path, out);
                page.day = day.to_owned();
                out.journal.push(page);
                return Ok(());
            }
        }
        note_agents(&track, path, out);
        if made {
            page.what = "text";
            out.written.push(page);
        } else {
            out.changed.push(page);
        }
        Ok(())
    }
}

/// The day a journal page is about, from its name.
fn journal_day(path: &str) -> Option<&str> {
    let day = crate::note_name::note_stem(path)?;
    let day = day.rsplit('/').next()?;
    crate::dates::is_real_day(day).then_some(day)
}

fn in_project(path: &str, project: &Option<String>) -> bool {
    project
        .as_ref()
        .is_none_or(|p| project_of(path).is_some_and(|of| of == *p))
}

fn project_in<'a>(out: &'a mut Happened, folder: &str) -> &'a mut HappenedProject {
    let at = match out.projects.iter().position(|p| p.folder == folder) {
        Some(at) => at,
        None => {
            out.projects.push(HappenedProject {
                folder: folder.to_owned(),
                ..HappenedProject::default()
            });
            out.projects.len() - 1
        }
    };
    &mut out.projects[at]
}

fn note_agents(track: &Track, path: &str, out: &mut Happened) {
    for client in &track.agents {
        let agent = match out.agents.iter().position(|a| a.client == *client) {
            Some(at) => &mut out.agents[at],
            None => {
                out.agents.push(HappenedAgent {
                    client: client.clone(),
                    ..HappenedAgent::default()
                });
                out.agents.last_mut().expect("just added")
            }
        };
        if !agent.paths.iter().any(|p| p == path) {
            agent.paths.push(path.to_owned());
        }
    }
}

/// A property's value in words.
fn said(value: Option<&Value>) -> Option<String> {
    match value? {
        Value::String(s) if !s.trim().is_empty() => Some(s.trim().to_owned()),
        _ => None,
    }
}
