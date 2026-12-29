//! What an op says about itself: its name, the note it changes and how many
//! bytes of text the agent sends.

use super::AgentOp;
use crate::pages::PageStep;

impl AgentOp {
    /// The op's name, as in the `Kasten-Op` trailer.
    pub fn name(&self) -> &'static str {
        match self {
            AgentOp::Capture { .. } => "capture",
            AgentOp::CreateNote { .. } => "create_note",
            AgentOp::Append { .. } => "append",
            AgentOp::ReplaceSection { .. } => "replace_section",
            AgentOp::UpdateProps { .. } => "update_props",
            AgentOp::Tags { .. } => "tags",
            AgentOp::Rename { .. } => "rename_note",
            AgentOp::Move { .. } | AgentOp::ToInbox { .. } => "move_note",
            AgentOp::JournalAppend { .. } => "journal_append",
            AgentOp::Trash { .. } => "trash_note",
            AgentOp::Edit { .. } => "propose_edit",
            AgentOp::TagSchema { .. } => "update_tag_schema",
            AgentOp::CreateBoard { .. } => "create_board",
            AgentOp::AddToBoard { .. } => "add_to_board",
            AgentOp::Connect { .. } => "connect",
            AgentOp::Group { .. } => "group_on_board",
            AgentOp::BoardChanges { .. } => "board_changes",
            AgentOp::Template { .. } => "template",
            AgentOp::EditDeck { .. } => "edit_deck",
            AgentOp::CreateDeck { .. } => "create_deck",
            AgentOp::CreateDiagram { .. } => "create_diagram",
            AgentOp::UpdateDiagram { .. } => "update_diagram",
            AgentOp::EditDiagram { .. } => "edit_diagram",
            AgentOp::SaveSource { .. } => "save_source",
            AgentOp::CreateLatexDoc { .. } => "create_latex_doc",
            AgentOp::AppendLatexFile { .. } => "append_latex_file",
            AgentOp::TrashLatexFile { .. } => "trash_latex_file",
            AgentOp::AddLatexAsset { .. } => "add_latex_asset",
            AgentOp::CiteReference { .. } => "cite_reference",
            AgentOp::ExportLatexPdf { .. } => "export_latex_pdf",
            AgentOp::SendPageToLatex { .. } => "send_page_to_latex",
            AgentOp::SmartCreate { .. } => "smart_create",
            AgentOp::SmartWrite { .. } => "smart_write",
            AgentOp::SmartDelete { .. } => "smart_delete",
            AgentOp::DeckScript { .. } => "deck_script",
            AgentOp::MakeAnimation { .. } => "make_animation",
            AgentOp::EditAnimation { .. } => "edit_animation",
            AgentOp::StudioWrite { .. } => "studio_write",
            AgentOp::StudioCreate { .. } => "studio_create",
            AgentOp::RequestSmartPages { .. } => "request_smart_pages",
            AgentOp::EditPage { .. } => "edit_page",
            AgentOp::Batch { .. } => "batch",
            AgentOp::SetParent { .. } => "set_parent",
            AgentOp::ReorderChildren { .. } => "reorder_children",
            AgentOp::CreateProject { .. } => "create_project",
            AgentOp::SetProjectState { .. } => "set_project_state",
            AgentOp::ProjectStanding { .. } => "project_standing",
            AgentOp::SetTagViews { .. } => "set_tag_views",
            AgentOp::RenameTag { .. } => "rename_tag",
            AgentOp::SetViewOrder { .. } => "set_view_order",
            AgentOp::DuplicateNote { .. } => "duplicate_note",
            AgentOp::RestoreNote { .. } => "restore_note",
            AgentOp::SetNoteMeta { .. } => "set_note_meta",
            AgentOp::ApplyTemplate { .. } => "apply_template",
            AgentOp::JournalDay { .. } => "journal_day",
            AgentOp::SetTask { .. } => "set_task",
            AgentOp::AddComment { .. } => "add_comment",
            AgentOp::ResolveComment { .. } => "resolve_comment",
            AgentOp::CreateCollection { .. } => "create_collection",
            AgentOp::UpdateCollection { .. } => "update_collection",
            AgentOp::AddReference { .. } => "add_reference",
            AgentOp::RenameDiagram { .. } => "rename_diagram",
            AgentOp::RenameBoard { .. } => "rename_board",
            AgentOp::MoveDiagram { .. } => "move_diagram",
            AgentOp::MoveBoard { .. } => "move_board",
            AgentOp::DuplicateDiagram { .. } => "duplicate_diagram",
            AgentOp::DuplicateBoard { .. } => "duplicate_board",
            AgentOp::UndoSession { .. } => "undo_session",
            AgentOp::SaveProjectSetup { .. } => "save_project_setup",
            AgentOp::MergeNotes { .. } => "merge_notes",
            AgentOp::SplitPage { .. } => "split_page",
            AgentOp::Organise { .. } => "organise_project",
        }
    }

    /// The existing note the op changes, if it names one.
    pub fn path(&self) -> Option<&str> {
        match self {
            AgentOp::Append { path, .. }
            | AgentOp::ReplaceSection { path, .. }
            | AgentOp::UpdateProps { path, .. }
            | AgentOp::Tags { path, .. }
            | AgentOp::Rename { path, .. }
            | AgentOp::Move { path, .. }
            | AgentOp::ToInbox { path }
            | AgentOp::Trash { path, .. }
            | AgentOp::Edit { path, .. }
            | AgentOp::UpdateDiagram { path, .. }
            | AgentOp::EditDiagram { path, .. }
            | AgentOp::EditPage { path, .. }
            | AgentOp::SetParent { path, .. }
            | AgentOp::SetProjectState { path, .. }
            | AgentOp::ProjectStanding { path, .. }
            | AgentOp::ReorderChildren { parent: path, .. }
            | AgentOp::DuplicateNote { path }
            | AgentOp::SetNoteMeta { path, .. }
            | AgentOp::ApplyTemplate { path, .. }
            | AgentOp::SetTask { path, .. }
            | AgentOp::AddComment { path, .. }
            | AgentOp::ResolveComment { path, .. }
            | AgentOp::RenameDiagram { path, .. }
            | AgentOp::RenameBoard { path, .. }
            | AgentOp::MoveDiagram { path, .. }
            | AgentOp::MoveBoard { path, .. }
            | AgentOp::DuplicateDiagram { path }
            | AgentOp::DuplicateBoard { path }
            | AgentOp::SplitPage { path, .. }
            | AgentOp::MergeNotes { into: path, .. }
            | AgentOp::EditAnimation { path, .. }
            | AgentOp::EditDeck { path, .. } => Some(path),
            // The page or deck that shows the new file.
            AgentOp::MakeAnimation { place, .. } => place.as_deref().and_then(AgentOp::path),
            // The deck the saved file belongs to.
            AgentOp::DeckScript { deck, .. } => Some(deck),
            // The smart page whose folder changes; the file is inside it.
            AgentOp::SmartWrite { page, .. } | AgentOp::SmartDelete { page, .. } => Some(page),
            // The page a new smart page is shown in, if any.
            AgentOp::SmartCreate { into, .. } => into.as_deref(),
            // The Studio's project page, whose folder changes; the file is inside it.
            AgentOp::StudioWrite { page, .. } => Some(page),
            // A new file has no file yet.
            AgentOp::SaveSource { path, base, .. } if !base.is_empty() => Some(path),
            AgentOp::AppendLatexFile { path, .. } | AgentOp::TrashLatexFile { path, .. } => {
                Some(path)
            }
            // The file a citation goes into.
            AgentOp::CiteReference { file, .. } => Some(file),
            AgentOp::AddToBoard { board, .. }
            | AgentOp::Connect { board, .. }
            | AgentOp::Group { board, .. }
            | AgentOp::BoardChanges { board, .. } => Some(board),
            _ => None,
        }
    }

    /// How many bytes of text the agent sends, for the size limit.
    pub fn bytes(&self) -> usize {
        let sum = |items: &[String]| items.iter().map(String::len).sum::<usize>();
        match self {
            AgentOp::Capture { markdown, tags } => markdown.len() + sum(tags),
            AgentOp::Append { markdown, .. }
            | AgentOp::ReplaceSection { markdown, .. }
            | AgentOp::JournalAppend { markdown, .. } => markdown.len(),
            AgentOp::CreateNote {
                title,
                body,
                tags,
                props,
                ..
            } => {
                title.len()
                    + body.len()
                    + sum(tags)
                    + serde_json::to_string(props).map_or(0, |p| p.len())
            }
            AgentOp::Edit { body, .. } => body.len(),
            AgentOp::UpdateProps { props, .. } => {
                serde_json::to_string(props).map_or(0, |p| p.len())
            }
            AgentOp::TagSchema { schema, .. } => {
                serde_json::to_string(schema).map_or(0, |p| p.len())
            }
            AgentOp::Tags { add, remove, .. } => sum(add) + sum(remove),
            AgentOp::Rename { title, .. } | AgentOp::CreateBoard { title, .. } => title.len(),
            AgentOp::AddToBoard { notes, .. } => sum(notes),
            AgentOp::Group { nodes, label, .. } => sum(nodes) + label.len(),
            AgentOp::Connect { label, .. } => label.as_ref().map_or(0, String::len),
            AgentOp::BoardChanges { changes, .. } => {
                serde_json::to_string(changes).map_or(0, |c| c.len())
            }
            AgentOp::Template { text, .. } => text.len(),
            AgentOp::EditDeck { sent, .. } | AgentOp::CreateDeck { sent, .. } => *sent,
            AgentOp::CreateDiagram { title, xml, .. } => title.len() + xml.len(),
            AgentOp::UpdateDiagram { xml, .. } => xml.len(),
            AgentOp::SaveSource { text, .. } => text.len(),
            AgentOp::CreateLatexDoc {
                title, template, ..
            } => title.len() + template.len(),
            AgentOp::AppendLatexFile { text, after, .. } => {
                text.len() + after.as_ref().map_or(0, String::len)
            }
            AgentOp::TrashLatexFile { .. } => 0,
            // A picture is limited by its own size limits (the guardrails on an agent's pictures).
            AgentOp::AddLatexAsset { name, .. } => name.len(),
            AgentOp::ExportLatexPdf { doc, .. } => doc.len(),
            AgentOp::CiteReference { key, at, .. } => {
                key.len() + at.as_ref().map_or(0, String::len)
            }
            AgentOp::SendPageToLatex {
                page,
                section,
                doc,
                title,
                template,
                project,
                ..
            } => {
                let len = |text: &Option<String>| text.as_ref().map_or(0, String::len);
                page.len() + len(section) + len(doc) + len(title) + template.len() + len(project)
            }
            AgentOp::SmartCreate {
                title,
                files,
                after,
                ..
            } => {
                title.len()
                    + after.as_ref().map_or(0, String::len)
                    + files
                        .iter()
                        .map(|f| f.path.len() + f.content.len())
                        .sum::<usize>()
            }
            AgentOp::SmartWrite { content, .. } => content.len(),
            AgentOp::SmartDelete { .. } => 0,
            AgentOp::DeckScript { file, content, .. } => file.len() + content.len(),
            // The still is the app's drawing, not the agent's words; the place is weighed as the op it is.
            AgentOp::MakeAnimation { settings, code, .. } => {
                code.len() + serde_json::to_string(settings).map_or(0, |s| s.len())
            }
            AgentOp::EditAnimation { code, settings, .. } => {
                code.as_ref().map_or(0, String::len)
                    + settings.as_ref().map_or(0, |settings| {
                        serde_json::to_string(settings).map_or(0, |s| s.len())
                    })
            }
            AgentOp::StudioWrite { path, content, .. } => path.len() + content.len(),
            AgentOp::StudioCreate { title, starter, .. } => {
                title.len() + starter.as_ref().map_or(0, String::len)
            }
            AgentOp::RequestSmartPages { reason, project } => {
                reason.len() + project.as_ref().map_or(0, String::len)
            }
            AgentOp::EditPage { steps, .. } => steps.iter().map(PageStep::bytes).sum(),
            // What the agent sent: the steps as they travel.
            AgentOp::EditDiagram { steps, .. } => {
                serde_json::to_string(steps).map_or(0, |s| s.len())
            }
            AgentOp::Move { .. }
            | AgentOp::ToInbox { .. }
            | AgentOp::Trash { .. }
            | AgentOp::SetParent { .. } => 0,
            AgentOp::Batch { ops, .. } => ops.iter().map(AgentOp::bytes).sum(),
            AgentOp::ReorderChildren { ids, .. } => sum(ids),
            AgentOp::CreateProject { title, setup } => {
                title.len() + setup.as_ref().map_or(0, String::len)
            }
            AgentOp::SetProjectState { state, .. } => {
                serde_json::to_string(state).map_or(0, |s| s.len())
            }
            AgentOp::ProjectStanding { standing, .. } => standing.text.len(),
            AgentOp::SetTagViews { tag, views } => {
                tag.len() + serde_json::to_string(views).map_or(0, |v| v.len())
            }
            AgentOp::RenameTag { tag, to } => tag.len() + to.len(),
            AgentOp::SetViewOrder { tag, view, ids } => tag.len() + view.len() + sum(ids),
            AgentOp::DuplicateNote { .. }
            | AgentOp::RestoreNote { .. }
            | AgentOp::JournalDay { .. }
            | AgentOp::SetTask { .. }
            | AgentOp::ResolveComment { .. }
            | AgentOp::MoveDiagram { .. }
            | AgentOp::MoveBoard { .. }
            | AgentOp::DuplicateDiagram { .. }
            | AgentOp::DuplicateBoard { .. }
            | AgentOp::UndoSession { .. } => 0,
            AgentOp::SetNoteMeta { key, value, .. } => {
                key.len() + value.as_ref().map_or(0, String::len)
            }
            AgentOp::ApplyTemplate { template, .. } => template.len(),
            AgentOp::AddComment { anchor, text, .. } => {
                text.len() + anchor.quote.as_ref().map_or(0, String::len) + anchor.section.len()
            }
            AgentOp::CreateCollection { name, edits } => {
                name.len() + serde_json::to_string(edits).map_or(0, |e| e.len())
            }
            AgentOp::UpdateCollection { edits, .. } => {
                serde_json::to_string(edits).map_or(0, |e| e.len())
            }
            AgentOp::AddReference { key, fields, .. } => {
                key.len() + fields.iter().map(|(k, v)| k.len() + v.len()).sum::<usize>()
            }
            AgentOp::RenameDiagram { title, .. } => title.len(),
            AgentOp::RenameBoard { title, .. } => title.len(),
            AgentOp::MergeNotes { from, .. } => sum(from),
            AgentOp::SplitPage {
                headings,
                blocks,
                title,
                ..
            } => {
                let named: usize = blocks.iter().map(|b| b.block.len() + b.hash.len()).sum();
                sum(headings) + named + title.as_ref().map_or(0, String::len)
            }
            AgentOp::Organise { plan } => plan.bytes(),
            AgentOp::SaveProjectSetup {
                project,
                slug,
                title,
                pages,
            } => {
                project.len()
                    + slug.len()
                    + title.len()
                    + pages.as_ref().map_or(0, |list| sum(list))
            }
        }
    }
}
