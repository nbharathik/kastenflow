//! Over MCP: the tools that look over many pages, merge and split them, and the
//! two that find and use the tools an agent was not sent (`groups`). Each is run
//! by its implementation in `tools`.

use rmcp::handler::server::tool::ToolCallContext;
use rmcp::handler::server::wrapper::Parameters;
use rmcp::model::{CallToolRequestParams, CallToolResponse, CallToolResult, ErrorData};
use rmcp::service::{RequestContext, RoleServer};
use rmcp::{tool, tool_router};

use crate::params_reshape::*;
use crate::server::{KastenServer, failed};
use crate::tools;

#[tool_router(router = reshape_tools, vis = "pub")]
impl KastenServer {
    #[tool(
        description = "Puts pages into one: the text of each goes to the end of the page that stays, under a heading with its title. Links to them lead to that section, their tags come along, and they go to the trash. One change, one undo. Ask the user first."
    )]
    async fn merge_notes(
        &self,
        context: RequestContext<RoleServer>,
        Parameters(a): Parameters<MergeNotesArgs>,
    ) -> CallToolResult {
        self.agent(&context, move |k| tools::merge_notes(k, a))
            .await
    }

    #[tool(
        description = "Makes sub-pages of a page's sections. The page keeps a link in each one's place, and links to those headings lead to the new pages. One change, one undo."
    )]
    async fn split_page(
        &self,
        context: RequestContext<RoleServer>,
        Parameters(a): Parameters<SplitPageArgs>,
    ) -> CallToolResult {
        self.agent(&context, move |k| tools::split_page(k, a)).await
    }

    #[tool(
        description = "Pages and cards that say the same thing twice: the same text, similar text, or the same title, the most alike first.",
        annotations(read_only_hint = true)
    )]
    async fn find_duplicates(
        &self,
        Parameters(a): Parameters<FindDuplicatesArgs>,
    ) -> CallToolResult {
        self.run(move |k| tools::find_duplicates(k, a)).await
    }

    #[tool(
        description = "A whole project in one call: its state, its pages as they stand inside each other with their headings, its boards, decks and diagrams.",
        annotations(read_only_hint = true)
    )]
    async fn project_outline(
        &self,
        Parameters(a): Parameters<ProjectOutlineArgs>,
    ) -> CallToolResult {
        self.run(move |k| tools::project_outline(k, a)).await
    }

    #[tool(
        description = "Puts a whole project in order by one plan. Without changes: what rules find (copies, broken links, empty pages, poor names). With changes: proposes them; the user ticks what they want, and what cannot be done is told."
    )]
    async fn organise_project(
        &self,
        context: RequestContext<RoleServer>,
        Parameters(a): Parameters<OrganiseProjectArgs>,
    ) -> CallToolResult {
        let session = self.session(&context);
        self.run(move |k| tools::organise_project(k, &session, a))
            .await
    }

    #[tool(
        description = "Finds the tools you were not sent, with their arguments and how to use them: for slide decks, whiteboards, tables, diagrams, LaTeX, smart pages, projects, comments, history and more. Then call them with use_tool.",
        annotations(read_only_hint = true)
    )]
    async fn find_tools(&self, Parameters(a): Parameters<FindToolsArgs>) -> CallToolResult {
        self.run(move |k| tools::find_tools(k, a)).await
    }

    #[tool(description = "Uses a tool that find_tools found, by its name and arguments.")]
    async fn use_tool(
        &self,
        context: RequestContext<RoleServer>,
        Parameters(a): Parameters<UseToolArgs>,
    ) -> Result<CallToolResponse, ErrorData> {
        let (name, args) = match tools::asked_for(&self.kasten, a) {
            Ok(asked) => asked,
            Err(why) => return Ok(failed(why).into()),
        };
        let router = self.every_route();
        let request = CallToolRequestParams::new(name.clone()).with_arguments(args);
        let answer = router
            .call(ToolCallContext::new(self, request, context))
            .await?;
        Ok(match answer {
            CallToolResponse::Complete(result) if tools::misread(&result) => {
                tools::with_arguments_of(&name, result).into()
            }
            other => other,
        })
    }
}
