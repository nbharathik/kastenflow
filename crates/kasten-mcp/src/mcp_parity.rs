//! The tools for what a person does with the page menu, the journal, to-dos,
//! comments, saved searches, the bibliography, whiteboards and the history:
//! their descriptions and schemas for `tools/list`, each built by `tools` and
//! run in the connection's session.

use rmcp::handler::server::wrapper::Parameters;
use rmcp::model::CallToolResult;
use rmcp::service::{RequestContext, RoleServer};
use rmcp::{tool, tool_router};

use crate::params_parity::*;
use crate::server::KastenServer;
use crate::tools;

#[tool_router(router = parity_tools, vis = "pub")]
impl KastenServer {
    #[tool(
        description = "Makes a copy of a page or card next to it, with its comments. Use it to start from an existing note without changing it. Locked notes are refused."
    )]
    async fn duplicate_note(
        &self,
        context: RequestContext<RoleServer>,
        Parameters(a): Parameters<DuplicateNoteArgs>,
    ) -> CallToolResult {
        self.agent(&context, move |k| tools::duplicate_note(k, a))
            .await
    }

    #[tool(
        description = "Brings a note back from the trash, with its sub-pages; a project's page brings the whole project back. Name it by title or the path list_trash gives. It comes back where it was, or under a free name if that place is taken."
    )]
    async fn restore_note(
        &self,
        context: RequestContext<RoleServer>,
        Parameters(a): Parameters<RestoreNoteArgs>,
    ) -> CallToolResult {
        self.agent(&context, move |k| tools::restore_note(k, a))
            .await
    }

    #[tool(
        description = "Changes one setting in a page's header: icon, cover, font (sans, serif, mono), width (normal, wide, full), text size (small, normal, large, xl), opens (where the page, the pages inside it and its links open: here, tab, right, peek-side, peek-center, stack) or layout (sections). Title: rename_note. A page's lock is only the user's to set. Locked pages are refused."
    )]
    async fn set_note_meta(
        &self,
        context: RequestContext<RoleServer>,
        Parameters(a): Parameters<SetNoteMetaArgs>,
    ) -> CallToolResult {
        self.agent(&context, move |k| tools::set_note_meta(k, a))
            .await
    }

    #[tool(
        description = "Fills an empty page from a template (list_templates names them), with the template's text and settings. A page that has text is refused, so a template never writes over writing."
    )]
    async fn apply_template(
        &self,
        context: RequestContext<RoleServer>,
        Parameters(a): Parameters<ApplyTemplateArgs>,
    ) -> CallToolResult {
        self.agent(&context, move |k| tools::apply_template(k, a))
            .await
    }

    #[tool(
        description = "Opens a day of the journal, made from the journal template if not there yet (today by default). get_journal only reads; journal_append adds text. With `project`, that project's journal."
    )]
    async fn journal_day(
        &self,
        context: RequestContext<RoleServer>,
        Parameters(a): Parameters<JournalDayArgs>,
    ) -> CallToolResult {
        self.agent(&context, move |k| tools::journal_day(k, a))
            .await
    }

    #[tool(
        description = "Ticks or unticks one to-do (a `- [ ]` line) in a note, changing only that check box. One that ends in words like `every monday` keeps its done line and gets its next one under it (`next` tells its line and day); unticking takes that back. Give the line and the note's hash from list_tasks; a note that changed since is refused, so read the to-dos again."
    )]
    async fn set_task(
        &self,
        context: RequestContext<RoleServer>,
        Parameters(a): Parameters<SetTaskArgs>,
    ) -> CallToolResult {
        self.agent(&context, move |k| tools::set_task(k, a)).await
    }

    #[tool(
        description = "Notes in the trash that can come back, newest first, with where each was. A project is one entry, and `project` counts what it holds. Use restore_note to bring one back.",
        annotations(read_only_hint = true)
    )]
    async fn list_trash(&self) -> CallToolResult {
        self.run(tools::list_trash).await
    }

    #[tool(
        description = "The vault's to-dos as the Tasks view lists them: open first, overdue before dated before undated. Filter by status, day, place and words. Each carries the line and note hash set_task needs.",
        annotations(read_only_hint = true)
    )]
    async fn list_tasks(&self, Parameters(a): Parameters<ListTasksArgs>) -> CallToolResult {
        self.run(move |k| tools::list_tasks(k, a)).await
    }

    #[tool(
        description = "Every project at a glance: status, health, how it stands in one sentence (`standing`), next action, review date, open to-dos and how many notes, boards and decks it holds. Use it before set_project_state.",
        annotations(read_only_hint = true)
    )]
    async fn list_projects(&self, Parameters(a): Parameters<ListProjectsArgs>) -> CallToolResult {
        self.run(move |k| tools::list_projects(k, a)).await
    }

    #[tool(
        description = "Adds a comment, signed by you, to a page, a section or some words in it, to point something out without changing the text. Locked pages are refused."
    )]
    async fn add_comment(
        &self,
        context: RequestContext<RoleServer>,
        Parameters(a): Parameters<AddCommentArgs>,
    ) -> CallToolResult {
        self.agent(&context, move |k| tools::add_comment(k, a))
            .await
    }

    #[tool(
        description = "Resolves a comment on a page, or opens it again. Comments are never deleted."
    )]
    async fn resolve_comment(
        &self,
        context: RequestContext<RoleServer>,
        Parameters(a): Parameters<ResolveCommentArgs>,
    ) -> CallToolResult {
        self.agent(&context, move |k| tools::resolve_comment(k, a))
            .await
    }

    #[tool(
        description = "The comments on a page with their ids, who wrote them and whether they are resolved.",
        annotations(read_only_hint = true)
    )]
    async fn list_comments(&self, Parameters(a): Parameters<ListCommentsArgs>) -> CallToolResult {
        self.run(move |k| tools::list_comments(k, a)).await
    }

    #[tool(
        description = "The saved searches (collections): name, query, filters, sort and how they show, with the hash update_collection needs.",
        annotations(read_only_hint = true)
    )]
    async fn list_collections(&self) -> CallToolResult {
        self.run(tools::list_collections).await
    }

    #[tool(
        description = "Saves a search under a name, such as \"#paper project:thesis\" shown as a table. It stores the search and not the notes it finds. Renaming and deleting saved searches stay with the user."
    )]
    async fn create_collection(
        &self,
        context: RequestContext<RoleServer>,
        Parameters(a): Parameters<CreateCollectionArgs>,
    ) -> CallToolResult {
        self.agent(&context, move |k| tools::create_collection(k, a))
            .await
    }

    #[tool(
        description = "Changes the settings of a saved search (query, when, filter, sort, display, icon); other lines of its file stay as they are. Give the hash from list_collections; a search that changed since is refused."
    )]
    async fn update_collection(
        &self,
        context: RequestContext<RoleServer>,
        Parameters(a): Parameters<UpdateCollectionArgs>,
    ) -> CallToolResult {
        self.agent(&context, move |k| tools::update_collection(k, a))
            .await
    }

    #[tool(
        description = "The vault's bibliography: references with their keys and fields, filtered by words. Pages and slides cite a key as [@key].",
        annotations(read_only_hint = true)
    )]
    async fn list_references(
        &self,
        Parameters(a): Parameters<ListReferencesArgs>,
    ) -> CallToolResult {
        self.run(move |k| tools::list_references(k, a)).await
    }

    #[tool(
        description = "What the user marked in PDFs and in pages kept from the web: the words, comment, colour and place of each, with a link to it. query: words that must all be in it, its comment or its source's title; source: one PDF or page by path, title or id; color: yellow, green, blue, pink or purple; limit: 50 unless given, at most 200; skip: the `next` of the last answer.",
        annotations(read_only_hint = true)
    )]
    async fn list_highlights(
        &self,
        Parameters(a): Parameters<ListHighlightsArgs>,
    ) -> CallToolResult {
        self.run(move |k| tools::list_highlights(k, a)).await
    }

    #[tool(
        description = "Adds a reference to the vault's bibliography. A work that is there already (same key, DOI or arXiv number) is refused. It always waits for the user's review unless they let you work on your own."
    )]
    async fn add_reference(
        &self,
        context: RequestContext<RoleServer>,
        Parameters(a): Parameters<AddReferenceArgs>,
    ) -> CallToolResult {
        self.agent(&context, move |k| tools::add_reference(k, a))
            .await
    }

    #[tool(
        description = "Changes a whiteboard with steps (add, move, resize, connect, group, align, arrange, style, lock, remove and more: see steps). Name a node by its id or its words, also one made in the same call. All steps are made or none, one undo. Taking many nodes or arrows off at once waits for the user."
    )]
    async fn board_edit(
        &self,
        context: RequestContext<RoleServer>,
        Parameters(a): Parameters<BoardEditArgs>,
    ) -> CallToolResult {
        self.agent(&context, move |k| tools::board_edit(k, a)).await
    }

    #[tool(
        description = "Sessions of agents that changed the vault, newest first, with how many changes each made and whether they were all taken back. Yours is the one you are working in.",
        annotations(read_only_hint = true)
    )]
    async fn list_sessions(&self, Parameters(a): Parameters<ListSessionsArgs>) -> CallToolResult {
        self.run(move |k| tools::list_sessions(k, a)).await
    }

    #[tool(
        description = "What agents did lately, session by session: each session's client name (a routine's name), how many changes it made, which notes it touched, how many proposals wait for the user, and whether it can still be taken back. The user's own edits are not in it.",
        annotations(read_only_hint = true)
    )]
    async fn activity_digest(
        &self,
        Parameters(a): Parameters<ActivityDigestArgs>,
    ) -> CallToolResult {
        self.run(move |k| tools::activity_digest(k, a)).await
    }

    #[tool(
        description = "Takes back every change of a session, newest first, keeping edits the user made since; a change they edited on the same lines stops it and is reported. Without a session it takes back your own. Another session's changes wait for the user's review (at once if the user lets you work on your own), so name another session only when asked to. A person's own changes are never taken back."
    )]
    async fn undo_session(
        &self,
        context: RequestContext<RoleServer>,
        Parameters(a): Parameters<UndoSessionArgs>,
    ) -> CallToolResult {
        let own = self.session(&context).id;
        self.agent(&context, move |k| tools::undo_session(k, a, &own))
            .await
    }
}
