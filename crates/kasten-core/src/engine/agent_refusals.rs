//! What agents may not write at all: templates, automations and hidden
//! folders, locked notes, links a locked note would lose, oversized writes. No trust or
//! approval lifts these.

use super::Kasten;
use super::page_edit::PageText;
use crate::agent::AgentOp;
use crate::error::{Error, Result};
use crate::frontmatter::{read_map, split};
use crate::note::NoteFile;
use crate::project_names::project_folder_in;
use crate::slug::slugify;

/// Whether agents must treat the page as locked: its lock is set, or its
/// header cannot be read, so a lock in it cannot be seen. (A header the
/// parser cannot make sense of reads as having no keys, `locked` included; and
/// a header that parses as plain YAML but not as the known keys does too.)
pub(super) fn locked_for_agents(note: &NoteFile) -> bool {
    if note.meta.locked {
        return true;
    }
    match read_map(split(&note.text).prefix) {
        Ok(keys) => keys.get("locked").is_some_and(|value| {
            value.as_bool() == Some(true)
                || value
                    .as_str()
                    .is_some_and(|text| matches!(text.trim(), "true" | "yes"))
        }),
        Err(_) => true,
    }
}

/// The longest title an agent may give, in characters. A title is copied into every page that links to it, so it is a
/// name and no place for a text.
const MOST_TITLE: usize = 200;

fn title_fits(op: &AgentOp) -> Result<()> {
    let title = match op {
        AgentOp::CreateNote { title, .. }
        | AgentOp::Rename { title, .. }
        | AgentOp::CreateBoard { title, .. }
        | AgentOp::CreateDeck { title, .. }
        | AgentOp::CreateDiagram { title, .. }
        | AgentOp::CreateLatexDoc { title, .. }
        | AgentOp::SmartCreate { title, .. }
        | AgentOp::StudioCreate { title, .. }
        | AgentOp::CreateProject { title, .. }
        | AgentOp::RenameBoard { title, .. }
        | AgentOp::RenameDiagram { title, .. } => title,
        _ => return Ok(()),
    };
    let long = title.chars().count();
    if long <= MOST_TITLE {
        return Ok(());
    }
    Err(Error::Invalid(format!(
        "A title may be at most {MOST_TITLE} characters; this one has {long}. Put the rest in the page"
    )))
}

impl Kasten {
    /// A path agents may write by its form alone: not a template, an
    /// automation or a private file. The whole folder of automations is
    /// closed, so that no note in it can be turned into one.
    pub(super) fn writable_form(path: &str) -> Result<()> {
        if crate::vault::in_automations(path) {
            return Err(Error::Invalid(format!(
                "{path} is read-only for agents: only a person makes, changes or removes automations"
            )));
        }
        // Where capitals do not count, `agents.md` is the same file.
        let same = cfg!(any(windows, target_os = "macos"));
        if crate::guard::files::is_guide(path)
            || (same && ["agents.md", "claude.md"].contains(&path.to_lowercase().as_str()))
        {
            return Err(Error::Invalid(format!(
                "{path} holds the rules for agents: only the person changes it"
            )));
        }
        if crate::vault::in_templates(path) || path.starts_with('.') || path.contains("/.") {
            return Err(Error::Invalid(format!(
                "{path} is read-only for agents (templates and hidden folders)"
            )));
        }
        Ok(())
    }

    /// A note or board agents may write: not a template or private file,
    /// not locked.
    pub(super) fn writable(&self, path: &str) -> Result<()> {
        Self::writable_form(path)?;
        // A LaTeX source is as writable as its document's folder (not locked).
        if crate::latex::is_source_path(path) {
            return self.latex_writable(path);
        }
        // A diagram's picture is as writable as its source, which is what an agent changes.
        if let Some(source) = path
            .strip_suffix(".svg")
            .filter(|s| s.ends_with(crate::diagrams::EXT))
        {
            return self.writable(source);
        }
        // An animation has no lock of its own; the pages that show it do (`animation_refusals`).
        if crate::animation::is_path(path) {
            return match super::animations::file_of(&self.vault, path)?.is_file() {
                true => Ok(()),
                false => Err(Error::NotFound(path.to_owned())),
            };
        }
        // Decks and diagrams have no lock, and a board has them on its nodes (board_refusals.rs): the folders and the file being
        // there are all that is asked.
        if let Some(ext) = [".canvas", ".deck", crate::diagrams::EXT]
            .into_iter()
            .find(|e| path.ends_with(e))
        {
            return match self.vault.file_of(path, &[ext])?.is_file() {
                true => Ok(()),
                false => Err(Error::NotFound(path.to_owned())),
            };
        }
        let note = self.vault.read(path)?;
        if locked_for_agents(&note) {
            return Err(Error::Invalid(format!(
                "“{}” is locked (or its header cannot be read): read-only for agents. Ask the owner to unlock it or use propose_edit elsewhere",
                note.meta.title
            )));
        }
        Ok(())
    }

    /// Refuses when a locked note other than `path` links to `title`, or by
    /// path to the note at `path`: the op would rewrite that link.
    pub(super) fn no_locked_links(&self, title: &str, path: &str, doing: &str) -> Result<()> {
        let mut linking = self.index().linking(title)?;
        if !path.is_empty() {
            linking.extend(self.index().linking_by_path(&[path])?);
        }
        for other in linking {
            if other != path && self.vault.read(&other).is_ok_and(|n| locked_for_agents(&n)) {
                return Err(Error::Invalid(format!(
                    "{other} is locked and links to “{title}”, so an agent cannot {doing}"
                )));
            }
        }
        Ok(())
    }

    /// `no_locked_links` for a new note, when its title is already in use.
    pub(super) fn no_locked_links_to_namesake(&self, title: &str) -> Result<()> {
        let title = title.trim();
        if self.index().by_title(title)?.is_empty() {
            return Ok(());
        }
        self.no_locked_links(title, "", "make another note with that title")
    }

    /// Guardrails no trust or approval lifts: these ops are refused.
    pub(crate) fn refusals(&self, op: &AgentOp) -> Result<()> {
        self.refusals_with(op, &|_| false, PageText::Vault)
    }

    /// `refusals`, where `staged_new` says which paths are notes only a
    /// staged change has: they are not in the vault to be read, so they are
    /// held to the rules of their form (they cannot be locked yet). `pages`
    /// says which text a page edit is tried against.
    pub(crate) fn refusals_with(
        &self,
        op: &AgentOp,
        staged_new: &dyn Fn(&str) -> bool,
        pages: PageText,
    ) -> Result<()> {
        // A batch is refused if any change in it is; the size limit is each
        // change's own (the batch has its own, in `check_shape`).
        if let AgentOp::Batch { ops, .. } = op {
            crate::batch::check_shape(ops)?;
            for (index, each) in ops.iter().enumerate() {
                self.refusals_with(each, staged_new, pages)
                    .and_then(|()| self.batch_rules(each))
                    .map_err(|err| crate::batch::refused(index, ops.len(), each, &err))?;
            }
            return Ok(());
        }
        let writable = |path: &str| {
            if staged_new(path) {
                Self::writable_form(path)
            } else {
                self.writable(path)
            }
        };
        let limit = self.config().guardrails.max_write_bytes;
        if op.bytes() as u64 > limit {
            return Err(Error::Invalid(format!(
                "A single write may be at most {} KB; this one is {} KB",
                limit / 1024,
                op.bytes() / 1024
            )));
        }
        title_fits(op)?;
        if let Some(path) = op.path() {
            writable(path)?;
        }
        match op {
            AgentOp::CreateNote {
                title,
                parent,
                template,
                project,
                ..
            } => {
                if let Some(parent) = parent {
                    writable(parent)?;
                } else if let Some(name) = project {
                    // Said now, not when a person has accepted it.
                    project_folder_in(&self.vault, name)?;
                }
                if let Some(name) = template {
                    crate::ops::not_an_action(name)?;
                    let path = format!("templates/{}.md", slugify(name));
                    if !self.vault.exists(&path) {
                        return Err(Error::Invalid(format!(
                            "No template called “{name}”; list_templates names them"
                        )));
                    }
                }
                // A title in use makes links to the other note name its path.
                self.no_locked_links_to_namesake(title)?;
            }
            AgentOp::Rename { path, .. } => {
                let title = self.vault.read(path)?.meta.title;
                self.no_locked_links(&title, path, "rename it")?;
            }
            // Sub-pages go to the trash along with their page, a board's locked
            // nodes with their board, a locked card's page from under it, and with a project all that is in its
            // folder.
            AgentOp::Trash { path, .. } => {
                let going = self.going_with(path)?;
                for page in &going.files {
                    self.writable(page)?;
                }
                if let Some(folder) = &going.project {
                    self.project_writable(folder)?;
                }
                for each in self.trash_touches(path)? {
                    self.no_locked_nodes(&each)?;
                    self.no_locked_cards(&each, "put it in the trash")?;
                }
            }
            AgentOp::BoardChanges { board, changes, .. } => {
                self.board_lock_refusals(board, changes)?;
            }
            // Sub-pages go along, and links to what moves may be rewritten.
            AgentOp::Move { path, .. } | AgentOp::ToInbox { path } => {
                let notes = self.index().notes()?;
                if let Some(root) = notes.iter().find(|n| n.path == *path) {
                    for moved in crate::moving::subtree(&notes, root) {
                        self.writable(&moved.path)?;
                        self.no_locked_links(&moved.title, &moved.path, "move it")?;
                    }
                }
            }
            AgentOp::Capture { markdown, .. } => {
                self.no_locked_links_to_namesake(&crate::capture::split(markdown).0)?;
            }
            AgentOp::JournalAppend { date, project, .. } => {
                let path =
                    crate::journal_path::journal_path_in(&self.vault, project.as_deref(), date)?;
                if self.vault.exists(&path) {
                    self.writable(&path)?;
                }
            }
            AgentOp::TagSchema { tag, schema } => {
                crate::tags::schema_yaml(tag, schema)?;
            }
            AgentOp::EditDeck { .. } | AgentOp::CreateDeck { .. } => self.deck_refusals(op)?,
            AgentOp::SaveSource { .. } => self.latex_refusals(op)?,
            AgentOp::CreateLatexDoc { .. }
            | AgentOp::AppendLatexFile { .. }
            | AgentOp::TrashLatexFile { .. } => self.latex_files_refusals(op)?,
            AgentOp::AddLatexAsset { .. }
            | AgentOp::CiteReference { .. }
            | AgentOp::SendPageToLatex { .. } => self.latex_more_refusals(op)?,
            AgentOp::ExportLatexPdf { .. } => self.latex_export_refusals(op)?,
            AgentOp::SmartWrite { .. } | AgentOp::SmartDelete { .. } => self.smart_refusals(op)?,
            AgentOp::DeckScript { .. } => self.deck_script_refusals(op)?,
            AgentOp::MakeAnimation { place, .. } => {
                self.animation_refusals(op)?;
                if let Some(place) = place {
                    self.refusals_with(place, staged_new, pages)?;
                }
            }
            AgentOp::EditAnimation { .. } => self.animation_refusals(op)?,
            AgentOp::StudioWrite { .. } | AgentOp::StudioCreate { .. } => {
                self.studio_refusals(op)?
            }
            AgentOp::SmartCreate { title, parent, .. } => {
                if let Some(parent) = parent {
                    writable(parent)?;
                }
                self.no_locked_links_to_namesake(title)?;
                self.smart_create_refusals(op)?;
            }
            AgentOp::RequestSmartPages { .. } => self.smart_request_refusals(op)?,
            AgentOp::EditPage { .. } => self.page_refusals(op, pages)?,
            AgentOp::SetParent { .. }
            | AgentOp::ReorderChildren { .. }
            | AgentOp::CreateProject { .. }
            | AgentOp::SetProjectState { .. }
            | AgentOp::ProjectStanding { .. }
            | AgentOp::SetTagViews { .. }
            | AgentOp::RenameTag { .. }
            | AgentOp::UpdateProps { .. } => self.structure_refusals(op, staged_new)?,
            AgentOp::SetViewOrder { .. } => self.view_order_refusals(op)?,
            AgentOp::DuplicateNote { .. }
            | AgentOp::RestoreNote { .. }
            | AgentOp::SetNoteMeta { .. }
            | AgentOp::ApplyTemplate { .. }
            | AgentOp::JournalDay { .. }
            | AgentOp::SetTask { .. }
            | AgentOp::AddComment { .. }
            | AgentOp::ResolveComment { .. }
            | AgentOp::CreateCollection { .. }
            | AgentOp::UpdateCollection { .. }
            | AgentOp::AddReference { .. }
            | AgentOp::RenameDiagram { .. }
            | AgentOp::RenameBoard { .. }
            | AgentOp::MoveDiagram { .. }
            | AgentOp::MoveBoard { .. }
            | AgentOp::DuplicateDiagram { .. }
            | AgentOp::DuplicateBoard { .. }
            | AgentOp::UndoSession { .. } => self.parity_refusals(op)?,
            AgentOp::MergeNotes { .. } | AgentOp::SplitPage { .. } => self.reshape_refusals(op)?,
            AgentOp::SaveProjectSetup { .. } => self.setup_save_refusals(op)?,
            AgentOp::Organise { plan } => self.organise_refusals(plan)?,
            AgentOp::CreateDiagram { .. }
            | AgentOp::UpdateDiagram { .. }
            | AgentOp::EditDiagram { .. } => {
                self.diagram_refusals(op)?;
            }
            AgentOp::Template {
                name, text, base, ..
            } => {
                let path = AgentOp::template_path(name)
                    .ok_or_else(|| Error::Invalid("A template needs a name".to_owned()))?;
                if !crate::frontmatter::yaml_ok(split(text).prefix) {
                    return Err(Error::Invalid(
                        "The template's frontmatter is not valid YAML".to_owned(),
                    ));
                }
                match (base, self.vault.exists(&path)) {
                    (None, true) => {
                        return Err(Error::Invalid(format!(
                            "A template called “{name}” already exists; update_template changes it"
                        )));
                    }
                    (Some(_), false) => return Err(Error::NotFound(path)),
                    _ => {}
                }
            }
            _ => {}
        }
        Ok(())
    }
}
