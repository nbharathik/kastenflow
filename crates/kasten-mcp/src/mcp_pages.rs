//! The page-block tools over MCP: their descriptions and schemas for
//! `tools/list`, each run by its implementation in `tools`.

use rmcp::handler::server::wrapper::Parameters;
use rmcp::model::CallToolResult;
use rmcp::service::{RequestContext, RoleServer};
use rmcp::{tool, tool_router};

use crate::params_pages::*;
use crate::server::KastenServer;
use crate::tools;

#[tool_router(router = page_tools, vis = "pub")]
impl KastenServer {
    #[tool(
        description = "A page as blocks (paragraph, heading, list, todo, table, code, quote, callout, toggle, columns, column, embed, math, divider, html): each with an id such as b3, a hash, its depth, the headings above it (when they differ from the block before) and its text. edit_page names blocks by id and hash. With `heading`, only that section; with `whole`, the full text of long blocks, to rewrite one.",
        annotations(read_only_hint = true)
    )]
    async fn read_page_blocks(
        &self,
        Parameters(args): Parameters<ReadPageBlocksArgs>,
    ) -> CallToolResult {
        self.run(move |k| tools::read_page_blocks(k, args)).await
    }

    #[tool(
        description = "Changes a page by its blocks, in one change: insert, replace, move or delete blocks, tick a task, put blocks in columns, a toggle or a callout, change table cells, rows and columns, add an embed. The way to reword or shorten part of a page. Steps name blocks by the id and hash read_page_blocks gave and are all made or none; a block that changed since is refused with what it holds now. Blocks no step names keep every byte. The answer gives the changed blocks with their new ids and hashes, for the next call, and warnings. Taking out over 40% of the page waits for review."
    )]
    async fn edit_page(
        &self,
        context: RequestContext<RoleServer>,
        Parameters(a): Parameters<EditPageArgs>,
    ) -> CallToolResult {
        self.agent(&context, move |k| tools::edit_page(k, a)).await
    }
}
