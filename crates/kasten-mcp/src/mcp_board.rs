//! The whiteboard tools over MCP: their descriptions and schemas for
//! `tools/list`, each run by its implementation in `tools`.

use rmcp::handler::server::wrapper::Parameters;
use rmcp::model::CallToolResult;
use rmcp::service::{RequestContext, RoleServer};
use rmcp::{tool, tool_router};

use crate::params::*;
use crate::params_parity::*;
use crate::server::KastenServer;
use crate::tools;

#[tool_router(router = board_tools, vis = "pub")]
impl KastenServer {
    #[tool(
        description = "Every whiteboard with its title, project and number of nodes.",
        annotations(read_only_hint = true)
    )]
    async fn list_boards(&self) -> CallToolResult {
        self.run(tools::list_boards).await
    }

    #[tool(
        description = "A whiteboard's nodes (cards with their note titles, stickies, sections, links) and connections. `kind`: outline, lint (what to fix), preview (SVG) or help (how to lay out a board).",
        annotations(read_only_hint = true)
    )]
    async fn read_board(&self, Parameters(a): Parameters<BoardArgs>) -> CallToolResult {
        self.run(move |k| tools::read_board(k, a)).await
    }

    #[tool(description = "A new, empty whiteboard in a project or the library.")]
    async fn create_board(
        &self,
        context: RequestContext<RoleServer>,
        Parameters(a): Parameters<CreateBoardArgs>,
    ) -> CallToolResult {
        self.agent(&context, move |k| tools::create_board(k, a))
            .await
    }

    #[tool(
        description = "Puts notes on a whiteboard as cards, laid out in a grid, clustered by tag, or at given positions."
    )]
    async fn add_to_board(
        &self,
        context: RequestContext<RoleServer>,
        Parameters(a): Parameters<AddToBoardArgs>,
    ) -> CallToolResult {
        self.agent(&context, move |k| tools::add_to_board(k, a))
            .await
    }

    #[tool(
        description = "Draws an arrow between two nodes on a whiteboard, with an optional label."
    )]
    async fn connect(
        &self,
        context: RequestContext<RoleServer>,
        Parameters(a): Parameters<ConnectArgs>,
    ) -> CallToolResult {
        self.agent(&context, move |k| tools::connect(k, a)).await
    }

    #[tool(description = "Gathers nodes on a whiteboard into a titled section.")]
    async fn group_on_board(
        &self,
        context: RequestContext<RoleServer>,
        Parameters(a): Parameters<GroupArgs>,
    ) -> CallToolResult {
        self.agent(&context, move |k| tools::group_on_board(k, a))
            .await
    }

    #[tool(
        description = "Gives a whiteboard a new title; its file, links, embeds and cards on other boards follow. Refused when a locked note names it."
    )]
    async fn rename_board(
        &self,
        context: RequestContext<RoleServer>,
        Parameters(a): Parameters<RenameBoardArgs>,
    ) -> CallToolResult {
        self.agent(&context, move |k| tools::rename_board(k, a))
            .await
    }

    #[tool(
        description = "Moves a whiteboard into a project, or into the library when no project is given. Links to it keep working. Refused when a locked note names it."
    )]
    async fn move_board(
        &self,
        context: RequestContext<RoleServer>,
        Parameters(a): Parameters<MoveBoardArgs>,
    ) -> CallToolResult {
        self.agent(&context, move |k| tools::move_board(k, a)).await
    }

    #[tool(description = "Copies a whiteboard next to it, with everything on it.")]
    async fn duplicate_board(
        &self,
        context: RequestContext<RoleServer>,
        Parameters(a): Parameters<DuplicateBoardArgs>,
    ) -> CallToolResult {
        self.agent(&context, move |k| tools::duplicate_board(k, a))
            .await
    }
}
