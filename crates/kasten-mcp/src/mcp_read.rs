//! The read tools over MCP: their descriptions and schemas for
//! `tools/list`, each run by its implementation in `tools`.

use rmcp::handler::server::wrapper::Parameters;
use rmcp::model::CallToolResult;
use rmcp::service::{RequestContext, RoleServer};
use rmcp::{tool, tool_router};

use crate::params::*;
use crate::server::KastenServer;
use crate::tools;

#[tool_router(router = read_tools, vis = "pub")]
impl KastenServer {
    #[tool(
        description = "Ranked full-text search with snippets, narrowed by tag, project, type and date. The query may hold on:2026-10-06, created:2026-10, updated:2026-09-01..2026-09-30 and under:<note id or path> (that page and its sub-pages). Words on boards and in diagrams are found too, with the `node` that says them.",
        annotations(read_only_hint = true)
    )]
    async fn search(&self, Parameters(args): Parameters<SearchArgs>) -> CallToolResult {
        self.run(move |k| tools::search(k, args)).await
    }

    #[tool(
        description = "A note: what it is, its properties and its Markdown, by id, title or path. A long one comes in parts, and each says how to get the next; `heading` reads one section.",
        annotations(read_only_hint = true)
    )]
    async fn read_note(&self, Parameters(args): Parameters<ReadNoteArgs>) -> CallToolResult {
        self.run(move |k| tools::read_note(k, args)).await
    }

    #[tool(
        description = "Notes without their text, newest first, filtered by project, tag or type.",
        annotations(read_only_hint = true)
    )]
    async fn list_notes(&self, Parameters(args): Parameters<ListNotesArgs>) -> CallToolResult {
        self.run(move |k| tools::list_notes(k, args)).await
    }

    #[tool(
        description = "Rows of a tag's database: the notes with that tag and their properties, filtered and sorted. Each row says its parent page (an id) and how many sub-pages it has (children). Formula properties are worked out for today and show in props; one that cannot be is empty and the row's problems says why.",
        annotations(read_only_hint = true)
    )]
    async fn query_tag(&self, Parameters(args): Parameters<QueryTagArgs>) -> CallToolResult {
        self.run(move |k| tools::query_tag(k, args)).await
    }

    #[tool(
        description = "A day's journal note; defaults to today. Reading never creates it. With `project`, that project's. With `happened`, what was written, changed and done, and by whom.",
        annotations(read_only_hint = true)
    )]
    async fn get_journal(&self, Parameters(args): Parameters<JournalArgs>) -> CallToolResult {
        self.run(move |k| tools::get_journal(k, args)).await
    }

    #[tool(
        description = "Commits that changed a note, newest first, with who made them (agent sessions included).",
        annotations(read_only_hint = true)
    )]
    async fn get_history(&self, Parameters(args): Parameters<HistoryArgs>) -> CallToolResult {
        self.run(move |k| tools::get_history(k, args)).await
    }

    #[tool(
        description = "Every tag in use with its note count, and the schemas (properties and views) of tags that have one.",
        annotations(read_only_hint = true)
    )]
    async fn list_tags(&self) -> CallToolResult {
        self.run(tools::list_tags).await
    }

    #[tool(
        description = "The vault's templates: name, type, icon, tags and a glimpse of each. Pages start from one with create_note's template.",
        annotations(read_only_hint = true)
    )]
    async fn list_templates(&self) -> CallToolResult {
        self.run(tools::list_templates).await
    }

    #[tool(
        description = "How this server is doing: version, vault, whether the vault keeps history (so your changes can be undone), your session, the mode, and whether slides can be drawn here, and what to do about a problem. Read it when something does not work.",
        annotations(read_only_hint = true)
    )]
    async fn server_status(&self, context: RequestContext<RoleServer>) -> CallToolResult {
        let session = self.peek_session(&context);
        let (transport, sent) = (self.transport(), self.sent());
        self.run(move |k| tools::server_status_over(k, session.as_ref(), transport, sent))
            .await
    }
}
