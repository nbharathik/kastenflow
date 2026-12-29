//! The steps of the app as the ops that make them. What a note says is only
//! ever put in as text: placeholders are read once, in the person's own
//! words, and never in what was put in for them.

use super::fill::text::{link, quoted};
use super::fill::{closed_day, filled};
pub use super::prompt::prompt_of;
use super::{Draft, Step};
use crate::agent::AgentOp;
use crate::error::Result;
use crate::links::Directory;
use crate::note::NoteMeta;
use crate::sources::one_line;
use crate::time::Instant;
use crate::{Kasten, slugify};

/// The ops of a run, and in words what each step does.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct Planned {
    pub ops: Vec<AgentOp>,
    pub words: Vec<String>,
}

/// The notes a run is about that are still there, in the order given.
pub(super) fn notes_of(kasten: &Kasten, subjects: &[String]) -> Result<Vec<NoteMeta>> {
    let mut paths = Vec::new();
    for subject in subjects {
        let path = match kasten.vault().exists(subject) {
            true => Some(subject.clone()),
            // Moved since: an id still finds it.
            false => kasten.path_of_id(subject)?,
        };
        paths.extend(path);
    }
    paths.dedup();
    kasten.notes_at(&paths)
}

/// The ops of the app's own steps for the notes in `subjects`. Nothing is
/// written. Notes agents may not write are left out, and said.
pub fn ops(kasten: &Kasten, draft: &Draft, subjects: &[String], now: Instant) -> Result<Planned> {
    let subjects = notes_of(kasten, subjects)?;
    let (closed, open): (Vec<&NoteMeta>, Vec<&NoteMeta>) = subjects
        .iter()
        .partition(|note| kasten.closed_to_agents(&note.path));
    let changes_notes = draft.steps.iter().any(|step| {
        matches!(
            step,
            Step::AddTag { .. } | Step::RemoveTag { .. } | Step::Move { .. }
        )
    });
    let mut planned = Planned::default();
    if changes_notes {
        for note in &closed {
            planned
                .words
                .push(format!("Leave {} alone: it is locked", quoted(&note.title)));
        }
    }
    let all = kasten.list()?;
    let texts = Texts {
        day: now.day(),
        directory: Directory::new(&all),
    };
    let mut tags = Tags::default();
    // A move goes last, once: what comes before finds the note where it was.
    let mut moved: Option<&Option<String>> = None;
    for step in &draft.steps {
        match step {
            Step::AddTag { tag } => {
                tags.add(tag);
                planned.about(&format!("Add the tag {} to", tag_words(tag)), &open);
            }
            Step::RemoveTag { tag } => {
                tags.remove(tag);
                planned.about(&format!("Take the tag {} off", tag_words(tag)), &open);
            }
            Step::Move { project } => moved = Some(project),
            Step::Journal { text } => {
                if closed_day(kasten, &texts.day) {
                    planned
                        .words
                        .push("Leave the journal alone: today's page is locked".to_owned());
                    continue;
                }
                let lines = texts.each(text, &subjects, true);
                planned.words.extend(
                    lines
                        .iter()
                        .map(|line| format!("Add to the journal: {line}")),
                );
                if !lines.is_empty() {
                    let mark = if starts_a_block(text) { "" } else { "- " };
                    planned.ops.push(AgentOp::JournalAppend {
                        date: texts.day.clone(),
                        markdown: lines
                            .iter()
                            .map(|line| format!("{mark}{line}"))
                            .collect::<Vec<_>>()
                            .join("\n"),
                        heading: None,
                        project: None,
                    });
                }
            }
            Step::Create {
                template,
                title,
                project,
            } => {
                for title in texts.each(title, &subjects, false) {
                    planned.words.push(format!(
                        "Make the page {} from the template {}",
                        quoted(&title),
                        quoted(template)
                    ));
                    planned.ops.push(AgentOp::CreateNote {
                        note_type: "page".to_owned(),
                        title,
                        body: String::new(),
                        project: project.as_deref().map(slugify),
                        tags: Vec::new(),
                        props: serde_json::Map::new(),
                        parent: None,
                        template: Some(template.clone()),
                    });
                }
            }
            Step::Fill { what, into } => {
                let made = filled(kasten, *what, *into, now)?;
                planned.ops.extend(made.ops);
                planned.words.push(made.words);
            }
            // The run asks, after these (run.rs).
            Step::Ask { .. } => {}
        }
    }
    if !tags.is_empty() {
        planned.ops.extend(open.iter().map(|note| AgentOp::Tags {
            path: note.path.clone(),
            add: tags.add.clone(),
            remove: tags.remove.clone(),
        }));
    }
    if let Some(project) = moved {
        planned.moves(project.as_deref(), &open);
    }
    Ok(planned)
}

impl Planned {
    /// Says `what` of the notes: by name for a few, else how many.
    fn about(&mut self, what: &str, notes: &[&NoteMeta]) {
        if notes.is_empty() {
            return;
        }
        let names = match notes.len() {
            1..=3 => notes
                .iter()
                .map(|note| quoted(&note.title))
                .collect::<Vec<_>>()
                .join(", "),
            n => format!("{n} notes"),
        };
        self.words.push(format!("{what} {names}"));
    }

    /// Moves the notes that are not there already.
    fn moves(&mut self, project: Option<&str>, notes: &[&NoteMeta]) {
        let folder = project.map(slugify);
        let going: Vec<&NoteMeta> = notes
            .iter()
            .copied()
            .filter(|note| match &folder {
                Some(folder) => note.project.as_ref() != Some(folder),
                None => !note.path.starts_with("inbox/"),
            })
            .collect();
        let place = project.map_or("the Inbox".to_owned(), |name| {
            format!("the project {}", quoted(name))
        });
        self.ops.extend(going.iter().map(|note| match &folder {
            Some(folder) => AgentOp::Move {
                path: note.path.clone(),
                project: Some(folder.clone()),
            },
            None => AgentOp::ToInbox {
                path: note.path.clone(),
            },
        }));
        self.about(&format!("Move to {place}:"), &going);
    }
}

fn tag_words(tag: &str) -> String {
    format!("#{}", one_line(tag).trim_start_matches('#'))
}

/// The tags all steps together add and take off; the later step wins.
#[derive(Default)]
struct Tags {
    add: Vec<String>,
    remove: Vec<String>,
}

impl Tags {
    fn add(&mut self, tag: &str) {
        self.remove.retain(|t| !t.eq_ignore_ascii_case(tag));
        self.add.push(tag.to_owned());
    }

    fn remove(&mut self, tag: &str) {
        self.add.retain(|t| !t.eq_ignore_ascii_case(tag));
        self.remove.push(tag.to_owned());
    }

    fn is_empty(&self) -> bool {
        self.add.is_empty() && self.remove.is_empty()
    }
}

/// Whether the person's line says itself what it is in Markdown: a list
/// item, a heading, a quote. Any other goes in as a list item.
fn starts_a_block(text: &str) -> bool {
    let text = text.trim_start();
    ["- ", "* ", "+ ", "> ", "#"]
        .iter()
        .any(|mark| text.starts_with(mark))
}

/// What the placeholders stand for.
struct Texts<'a> {
    day: String,
    directory: Directory<'a>,
}

impl Texts<'_> {
    /// `text` for each of the notes when it speaks of one, else once. Each is
    /// one line. `in_markdown`: a title goes in as plain words.
    fn each(&self, text: &str, notes: &[NoteMeta], in_markdown: bool) -> Vec<String> {
        let of_a_note = text.contains("{{title}}") || text.contains("{{link}}");
        let lines: Vec<String> = if of_a_note && !notes.is_empty() {
            notes
                .iter()
                .map(|note| one_line(&self.fill(text, Some(note), in_markdown)))
                .collect()
        } else {
            vec![one_line(&self.fill(text, None, in_markdown))]
        };
        lines.into_iter().filter(|line| !line.is_empty()).collect()
    }

    /// The placeholders of `text`, read once from left to right.
    fn fill(&self, text: &str, note: Option<&NoteMeta>, in_markdown: bool) -> String {
        let mut out = String::with_capacity(text.len());
        let mut rest = text;
        while let Some(at) = rest.find("{{") {
            out.push_str(&rest[..at]);
            rest = &rest[at..];
            let known = ["{{date}}", "{{title}}", "{{link}}"]
                .into_iter()
                .find(|name| rest.starts_with(name));
            match (known, note) {
                (Some("{{date}}"), _) => out.push_str(&self.day),
                (Some("{{title}}"), Some(note)) if in_markdown => out.push_str(&plain(&note.title)),
                (Some("{{title}}"), Some(note)) => out.push_str(&one_line(&note.title)),
                (Some("{{link}}"), Some(note)) if in_markdown => {
                    out.push_str(&link(&self.directory, note));
                }
                (Some("{{link}}"), Some(note)) => out.push_str(&one_line(&note.title)),
                // No note started it.
                (Some(_), None) => {}
                // Not one of these: as typed.
                _ => {
                    out.push_str("{{");
                    rest = &rest[2..];
                    continue;
                }
            }
            rest = &rest[known.map_or(0, str::len)..];
        }
        out.push_str(rest);
        out
    }
}

/// A title as words in a line of Markdown: it makes no link, opens no code
/// and hides nothing after it.
fn plain(title: &str) -> String {
    one_line(title)
        .chars()
        .filter(|c| !matches!(c, '[' | ']' | '|'))
        .collect::<String>()
        .replace('`', "'")
        .replace('<', "\\<")
}
