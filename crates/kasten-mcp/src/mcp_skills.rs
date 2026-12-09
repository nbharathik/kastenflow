//! The skills tool over MCP: its description and schema for `tools/list`, run by its implementation
//! in `tools`. One tool with a `kind`, so the tool list stays short.

use kasten_core::Instant;
use kasten_core::agent::Session;
use rmcp::handler::server::wrapper::Parameters;
use rmcp::model::CallToolResult;
use rmcp::service::{RequestContext, RoleServer};
use rmcp::{tool, tool_router};

use crate::params_skills::{SkillsArgs, SkillsKind};
use crate::server::KastenServer;
use crate::tools;

#[tool_router(router = skills_tools, vis = "pub")]
impl KastenServer {
    #[tool(
        description = "Skills, styles and memory the user keeps for you: pages tagged #skill in the Skills project. One tool, with a kind. list gives them; read gives one's text; save adds one or changes the one with that title (a new skill or a change waits for the user, unless Autonomous). Before writing pages, slides or boards, list and follow the active ones."
    )]
    async fn skills(
        &self,
        context: RequestContext<RoleServer>,
        Parameters(a): Parameters<SkillsArgs>,
    ) -> CallToolResult {
        // Only saving is the session's work; looking is not counted against the client's session.
        let session = if a.kind == SkillsKind::Save {
            self.session(&context)
        } else {
            Session::start("skills", Instant::now())
        };
        self.run(move |k| tools::skills(k, &session, tools::Writes::Direct, a))
            .await
    }
}
