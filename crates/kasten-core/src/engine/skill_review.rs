//! A page tagged `#skill` is a standing instruction to every agent: they are
//! told to list the skills and follow the active ones. So what an agent does
//! to one waits for the person in every mode, Autonomous too, whichever tool
//! makes the change (an append, a block edit, a property, a tag, a new page, a
//! copy, a template that carries the tag, the trash, an undo). Nothing an agent wrote is
//! followed as a skill until a person has said yes to it. The same change on
//! an ordinary page is judged as it always was.

use super::Kasten;
use super::setup_plan::plan_setup;
use super::setups::SetupTarget;
use crate::agent::AgentOp;
use crate::error::Result;
use crate::frontmatter::{Front, split};
use crate::policy::OpClass;
use crate::skills::is_skill_tag;

const WHY: &str = "A skill is an instruction for every assistant, so a change to one waits for you";

/// Whether a file's text carries the skill tag.
fn tagged(text: &str) -> bool {
    Front::read(split(text).prefix)
        .tags
        .is_some_and(|tags| tags.0.iter().any(|t| is_skill_tag(t)))
}

impl Kasten {
    /// Whether the note at `path` is a skill: it carries the `skill` tag and is no template.
    /// A path with no note is not one (the op itself fails later).
    fn is_skill_page(&self, path: &str) -> bool {
        self.vault.read(path).is_ok_and(|note| {
            note.meta.kind != "template" && note.meta.tags.iter().any(|t| is_skill_tag(t))
        })
    }

    /// Whether the note at `path` or a sub-page of it, which goes where it goes, is a skill.
    fn holds_a_skill(&self, path: &str) -> Result<bool> {
        let notes = self.list()?;
        Ok(notes.iter().find(|n| n.path == path).is_some_and(|root| {
            crate::moving::subtree(&notes, root)
                .iter()
                .any(|n| self.is_skill_page(&n.path))
        }))
    }

    /// Whether what starts from the template `name` is a skill.
    fn is_skill_template(&self, name: &str) -> bool {
        crate::ops::template_text(&self.vault, name).is_ok_and(|text| tagged(&text))
    }

    /// Whether taking a session's changes back would change a skill, or make a page one again.
    fn undo_changes_a_skill(&self, session: &str) -> Result<bool> {
        for commit in self.session_commits_left(session)? {
            for file in self.commit_changes(&commit)? {
                if [&file.before, &file.after]
                    .into_iter()
                    .flatten()
                    .any(|text| tagged(text))
                    || self.is_skill_page(&file.path)
                {
                    return Ok(true);
                }
            }
        }
        Ok(false)
    }

    /// Whether a project made from the setup `id` would hold a skill.
    fn setup_has_a_skill(&self, id: &str, title: &str) -> Result<bool> {
        let target = SetupTarget::New {
            title: title.trim().to_owned(),
        };
        let planned = plan_setup(&self.vault, id, &target)?;
        Ok(planned.files.iter().any(|(_, text)| tagged(text)))
    }

    /// `Person` for an op that changes a skill page, makes one, or tags a page as one.
    pub(super) fn skill_review_reason(&self, op: &AgentOp) -> Result<OpClass> {
        let waits = match op {
            AgentOp::CreateNote { tags, template, .. } => {
                tags.iter().any(|t| is_skill_tag(t))
                    || template
                        .as_deref()
                        .is_some_and(|t| self.is_skill_template(t))
            }
            AgentOp::Capture { tags, .. } => tags.iter().any(|t| is_skill_tag(t)),
            AgentOp::Tags { path, add, .. } => {
                add.iter().any(|t| is_skill_tag(t)) || self.is_skill_page(path)
            }
            // Another tag called `skill` makes every page of it a skill.
            AgentOp::RenameTag { tag, to } => is_skill_tag(tag) || is_skill_tag(to),
            AgentOp::Template { text, .. } => tagged(text),
            AgentOp::ApplyTemplate { path, template, .. } => {
                self.is_skill_page(path) || self.is_skill_template(template)
            }
            AgentOp::RestoreNote { path } => {
                self.read_trashed(path).is_ok_and(|text| tagged(&text))
            }
            AgentOp::JournalAppend { date, project, .. } => {
                crate::journal_path::journal_path_in(&self.vault, project.as_deref(), date)
                    .is_ok_and(|path| self.is_skill_page(&path))
            }
            AgentOp::Trash { path, .. } => self.holds_a_skill(path)?,
            AgentOp::UndoSession { session } => self.undo_changes_a_skill(session)?,
            AgentOp::CreateProject {
                title,
                setup: Some(id),
            } => self.setup_has_a_skill(id, title)?,
            AgentOp::Append { path, .. }
            | AgentOp::ReplaceSection { path, .. }
            | AgentOp::UpdateProps { path, .. }
            | AgentOp::Edit { path, .. }
            | AgentOp::EditPage { path, .. }
            | AgentOp::SetNoteMeta { path, .. }
            | AgentOp::SetProjectState { path, .. }
            | AgentOp::ProjectStanding { path, .. }
            | AgentOp::SetTask { path, .. }
            | AgentOp::DuplicateNote { path }
            | AgentOp::Rename { path, .. } => self.is_skill_page(path),
            AgentOp::SplitPage { path, into, .. } => {
                self.is_skill_page(path) || into.as_ref().is_some_and(|p| self.is_skill_page(p))
            }
            AgentOp::MergeNotes { into, from } => {
                self.is_skill_page(into) || from.iter().any(|path| self.is_skill_page(path))
            }
            AgentOp::SmartCreate {
                into: Some(into), ..
            } => self.is_skill_page(into),
            _ => false,
        };
        Ok(if waits {
            OpClass::Person(WHY.to_owned())
        } else {
            OpClass::Ordinary
        })
    }
}
