//! The Studio tool over MCP: its description and schema for `tools/list`, run by its implementation
//! in `tools`. One tool with a `kind`, so the tool list stays short.

use kasten_core::Instant;
use kasten_core::agent::Session;
use rmcp::handler::server::wrapper::Parameters;
use rmcp::model::CallToolResult;
use rmcp::service::{RequestContext, RoleServer};
use rmcp::{tool, tool_router};

use crate::params_studio::{StudioArgs, StudioKind};
use crate::server::KastenServer;
use crate::tools;

#[tool_router(router = studio_tools, vis = "pub")]
impl KastenServer {
    #[tool(
        description = "Studios: projects whose page you write whole as html, css and js, which KastenFlow runs in a sandbox as custom views and small tools over the user's notes. One tool, with a kind. Call it with kind help first (rules, the bridge, the style kit). create makes a Studio from a starter; files lists its files, hashes, manifest, problems and the errors its page reported; read reads one file; write writes files whole against the hash you read; manifest and lint check your work. The page reads only what its manifest.json lists. Nothing is deleted. The user must press Allow to run your code, and in Review mode each change waits for them."
    )]
    async fn studio(
        &self,
        context: RequestContext<RoleServer>,
        Parameters(a): Parameters<StudioArgs>,
    ) -> CallToolResult {
        // Only making a Studio or writing a file is the session's work. The other kinds only read: they are not
        // counted against the client's session (which a client's idle time and its Undo go by).
        let session = if matches!(a.kind, StudioKind::Create | StudioKind::Write) {
            self.session(&context)
        } else {
            Session::start("studio", Instant::now())
        };
        self.run(move |k| tools::studio(k, &session, tools::Writes::Direct, a))
            .await
    }
}
