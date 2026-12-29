//! The structure tools over MCP: their descriptions and schemas for
//! `tools/list`, each built by `tools` and run in the connection's session.

use rmcp::handler::server::wrapper::Parameters;
use rmcp::model::CallToolResult;
use rmcp::service::{RequestContext, RoleServer};
use rmcp::{tool, tool_router};

use crate::params_structure::*;
use crate::server::KastenServer;
use crate::tools;

#[tool_router(router = structure_tools, vis = "pub")]
impl KastenServer {
    #[tool(
        description = "Puts a page inside another as a sub-page, or with no parent takes it out. A page that goes inside a page of another project moves there with its sub-pages; links keep working. A page cannot go inside itself or its own sub-pages. Locked pages are refused."
    )]
    async fn set_parent(
        &self,
        context: RequestContext<RoleServer>,
        Parameters(a): Parameters<SetParentArgs>,
    ) -> CallToolResult {
        self.agent(&context, move |k| tools::set_parent(k, a)).await
    }

    #[tool(
        description = "Sets the order a page's sub-pages are shown in: list them first to last. Those you leave out follow alphabetically; an empty list goes back to alphabetical."
    )]
    async fn reorder_children(
        &self,
        context: RequestContext<RoleServer>,
        Parameters(a): Parameters<ReorderChildrenArgs>,
    ) -> CallToolResult {
        self.agent(&context, move |k| tools::reorder_children(k, a))
            .await
    }

    #[tool(
        description = "Starts a new project, empty or from a setup (list_setups names them) with its pages. An existing project is never touched: the new one takes the next free name. A setup that adds tag schemas waits for review."
    )]
    async fn create_project(
        &self,
        context: RequestContext<RoleServer>,
        Parameters(a): Parameters<CreateProjectArgs>,
    ) -> CallToolResult {
        self.agent(&context, move |k| tools::create_project(k, a))
            .await
    }

    #[tool(
        description = "The setups a new project can start from (create_project's setup), built-in and the user's saved ones: id, name, a line about it, the pages it makes and the tag databases it brings.",
        annotations(read_only_hint = true)
    )]
    async fn list_setups(&self) -> CallToolResult {
        self.run(tools::list_setups).await
    }

    #[tool(
        description = "Saves a project as a setup new projects can start from (pages, the whiteboards, decks and diagrams you name, tag schemas and views, default properties). The project is not changed. Always waits for the user's review unless agents work on their own. A locked project or page is refused."
    )]
    async fn save_project_setup(
        &self,
        context: RequestContext<RoleServer>,
        Parameters(a): Parameters<SaveProjectSetupArgs>,
    ) -> CallToolResult {
        self.agent(&context, move |k| tools::save_project_setup(k, a))
            .await
    }

    #[tool(
        description = "Sets a project's status, health, next action and review days, or proposes how it stands in one sentence (`standing`), which waits for the user. Every value is checked first and a bad one changes nothing. This is the only way to change them: update_props refuses those keys on a project page."
    )]
    async fn set_project_state(
        &self,
        context: RequestContext<RoleServer>,
        Parameters(a): Parameters<SetProjectStateArgs>,
    ) -> CallToolResult {
        self.agent(&context, move |k| tools::set_project_state(k, a))
            .await
    }

    #[tool(
        description = "Sets the views a tag's database shows (table, kanban, list, calendar, gallery, timeline with its start and optional end date, group_by and scale week, month or quarter, or chart with chart column, bar, line, area, pie, ring or number, group_by, interval for dates, measure count, sum, average, min or max of the number property value, and color_by); its colour and properties stay. Views can sort and filter by a formula property. Leaving out an existing view waits for review; for a tag with no schema use update_tag_schema."
    )]
    async fn set_tag_views(
        &self,
        context: RequestContext<RoleServer>,
        Parameters(a): Parameters<SetTagViewsArgs>,
    ) -> CallToolResult {
        self.agent(&context, move |k| tools::set_tag_views(k, a))
            .await
    }

    #[tool(
        description = "Gives a tag another name everywhere, or merges it into a tag there is: in notes, its database and views, collections, project tables, smart pages and links, as one change with one undo. Use it instead of adding and removing tags note by note. Always waits for review. Refused for the app's own tags (task, skill, capture) and when a locked note has the tag."
    )]
    async fn rename_tag(
        &self,
        context: RequestContext<RoleServer>,
        Parameters(a): Parameters<RenameTagArgs>,
    ) -> CallToolResult {
        self.agent(&context, move |k| tools::rename_tag(k, a)).await
    }

    #[tool(
        description = "Puts the rows of one view of a tag's database in the order you give, first to last, as a person would drag them. No note is touched. Rows you leave out follow at the end, an empty list takes the order away, and it applies only while the view has no sort. The tag needs a schema with that view. An ordinary write."
    )]
    async fn set_view_order(
        &self,
        context: RequestContext<RoleServer>,
        Parameters(a): Parameters<SetViewOrderArgs>,
    ) -> CallToolResult {
        self.agent(&context, move |k| tools::set_view_order(k, a))
            .await
    }
}
