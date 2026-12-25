//! A page tagged `#skill` is a standing instruction to every agent: they are
//! told to list the skills and follow the active ones. So what an agent does
//! to one waits for the person in every mode but Autonomous, whichever tool
//! makes the change (an append, a block edit, a property, a tag, a new page).
//! The same change on an ordinary page is judged as it always was.

use super::Kasten;
use crate::agent::AgentOp;
use crate::policy::OpClass;
use crate::skills::TAG;

const WHY: &str =
    "A skill is an instruction for every assistant, so a change to one waits for review";

fn is_skill_tag(tag: &str) -> bool {
    tag.trim().trim_start_matches('#').eq_ignore_ascii_case(TAG)
}

impl Kasten {
    /// Whether the note at `path` is a skill: it carries the `skill` tag and is no template.
    /// A path with no note is not one (the op itself fails later).
    fn is_skill_page(&self, path: &str) -> bool {
        self.vault.read(path).is_ok_and(|note| {
            note.meta.kind != "template" && note.meta.tags.iter().any(|t| is_skill_tag(t))
        })
    }

    /// `Always` for an op that changes a skill page, makes one, or tags a page as one.
    pub(super) fn skill_review_reason(&self, op: &AgentOp) -> OpClass {
        let waits = match op {
            AgentOp::CreateNote { tags, .. } | AgentOp::Capture { tags, .. } => {
                tags.iter().any(|t| is_skill_tag(t))
            }
            AgentOp::Tags { path, add, .. } => {
                add.iter().any(|t| is_skill_tag(t)) || self.is_skill_page(path)
            }
            AgentOp::Append { path, .. }
            | AgentOp::ReplaceSection { path, .. }
            | AgentOp::UpdateProps { path, .. }
            | AgentOp::Edit { path, .. }
            | AgentOp::EditPage { path, .. }
            | AgentOp::SetNoteMeta { path, .. }
            | AgentOp::SetTask { path, .. }
            | AgentOp::ApplyTemplate { path, .. }
            | AgentOp::Rename { path, .. } => self.is_skill_page(path),
            AgentOp::SplitPage { path, into, .. } => {
                self.is_skill_page(path) || into.as_ref().is_some_and(|p| self.is_skill_page(p))
            }
            AgentOp::MergeNotes { into, from } => {
                self.is_skill_page(into) || from.iter().any(|path| self.is_skill_page(path))
            }
            _ => false,
        };
        if waits {
            OpClass::Always(WHY.to_owned())
        } else {
            OpClass::Ordinary
        }
    }
}
