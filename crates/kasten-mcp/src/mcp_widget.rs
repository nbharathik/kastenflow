//! The `widget` tool over MCP: its description and schema for `tools/list`, run by its
//! implementation in `tools`. One tool with an `action`, so the tool list stays short.

use kasten_core::Instant;
use kasten_core::agent::Session;
use rmcp::handler::server::wrapper::Parameters;
use rmcp::model::CallToolResult;
use rmcp::service::{RequestContext, RoleServer};
use rmcp::{tool, tool_router};

use crate::params_widget::WidgetArgs;
use crate::server::KastenServer;
use crate::tools;

#[tool_router(router = widget_tools, vis = "pub")]
impl KastenServer {
    #[tool(
        description = "Small live blocks in a page (counter, clock, countdown, progress, task list, habit, chart, calculator), each a few lines such as `counter: Water` over `goal: 8`. add and change need no read first; what cannot be drawn is refused with the line to fix. help gives every part and setting."
    )]
    async fn widget(
        &self,
        context: RequestContext<RoleServer>,
        Parameters(a): Parameters<WidgetArgs>,
    ) -> CallToolResult {
        // Looking is not the session's work: it is not counted against it.
        let session = if a.action.reads() {
            Session::start("widget", Instant::now())
        } else {
            self.session(&context)
        };
        self.run(move |k| tools::widget(k, &session, tools::Writes::Direct, a))
            .await
    }
}
