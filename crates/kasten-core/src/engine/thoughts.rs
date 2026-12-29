//! Keeping a thought as it was typed: read once (thought.rs), then a card in
//! the Inbox or a project, or a to-do on a project's own page.

use super::Kasten;
use crate::error::{Error, Result};
use crate::history::Actor;
use crate::note::NoteFile;
use crate::sections::{append_under, section_span};
use crate::slug::slugify;
use crate::thought::{Project, Reading, Thought, has_tag, read, tag_of};
use crate::time::Instant;

/// The heading a project's page keeps its own to-dos under.
const TODO_HEADING: &str = "To-dos";

/// A thought that was kept.
#[derive(Debug, Clone)]
pub struct KeptThought {
    /// The new card, or the project's page a to-do was added to.
    pub note: NoteFile,
    pub thought: Thought,
}

impl Kasten {
    /// What `text` means in this vault at `now`: its projects are the ones
    /// `>name` can mean, and the day and time are the person's.
    pub fn read_thought(&self, text: &str, now: Instant) -> Result<Thought> {
        Ok(read(
            text,
            &Reading {
                projects: self.projects_to_name()?,
                ..Reading::at(now)
            },
        ))
    }

    /// Keeps what was typed as what it means: a card in the Inbox, or in the
    /// project it names or else `project`, with `tags` and those it names. A
    /// to-do for a project goes under the to-dos of the project's page
    /// instead. One change, so one undo.
    pub fn keep_thought(
        &self,
        actor: &Actor,
        text: &str,
        tags: &[String],
        project: Option<&str>,
        now: Instant,
    ) -> Result<KeptThought> {
        let thought = self.read_thought(text, now)?;
        if thought.markdown.is_empty() {
            return Err(Error::Invalid("Nothing to keep: the text is empty".into()));
        }
        let project = thought
            .project
            .as_ref()
            .map(|p| p.slug.as_str())
            .or(project);
        let page = match project {
            Some(project) if thought.todo => self.project_page(project)?,
            _ => None,
        };
        let line = with_tags(&thought, tags);
        let note = if let (Some(page), Some(line)) = (page, line) {
            self.append_with(actor, &page, now, |body| {
                if section_span(body, TODO_HEADING).is_ok() {
                    append_under(body, &line, Some(TODO_HEADING))
                } else {
                    append_under(body, &format!("## {TODO_HEADING}\n\n{line}"), None)
                }
            })?
        } else {
            let tags = thought.tags_with(tags);
            self.capture_in(actor, &thought.markdown, &tags, project, now)?
        };
        Ok(KeptThought { note, thought })
    }

    /// The projects by folder and title. One whose folder a card cannot be
    /// put in by name is left out, so its name stays words.
    fn projects_to_name(&self) -> Result<Vec<Project>> {
        Ok(self
            .list()?
            .into_iter()
            .filter(|note| note.kind == "project")
            .filter_map(|note| {
                let slug = note.project.filter(|slug| slugify(slug) == *slug)?;
                Some(Project {
                    slug,
                    title: note.title,
                })
            })
            .collect())
    }

    fn project_page(&self, slug: &str) -> Result<Option<String>> {
        let page = self
            .list()?
            .into_iter()
            .find(|note| note.kind == "project" && note.project.as_deref() == Some(slug));
        Ok(page.map(|note| note.path))
    }
}

/// A to-do's Markdown with `tags` written behind its first line, as a line on
/// a page has no other place for them. None when one cannot be written so.
fn with_tags(thought: &Thought, tags: &[String]) -> Option<String> {
    let mut words = String::new();
    for tag in tags {
        let mark = format!("#{}", tag.trim().trim_start_matches('#'));
        if mark == "#" || has_tag(&thought.tags, &mark) {
            continue;
        }
        if tag_of(&mark) != Some(&mark[1..]) {
            return None;
        }
        words.push_str(&format!(" {mark}"));
    }
    let (first, rest) = match thought.markdown.split_once('\n') {
        Some((first, rest)) => (first, Some(rest)),
        None => (thought.markdown.as_str(), None),
    };
    Some(match rest {
        Some(rest) => format!("{first}{words}\n{rest}"),
        None => format!("{first}{words}"),
    })
}
