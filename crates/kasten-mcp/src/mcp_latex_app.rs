//! The LaTeX tool that needs the app to keep something: `latex_export_pdf`.
//! It belongs to the LaTeX plugin with the others (`mcp_latex.rs`), and is
//! listed only while it is on.

use rmcp::handler::server::wrapper::Parameters;
use rmcp::model::CallToolResult;
use rmcp::service::{RequestContext, RoleServer};
use rmcp::{tool, tool_router};

use crate::params_latex::LatexExportPdfArgs;
use crate::server::KastenServer;
use crate::tools;

#[tool_router(router = latex_app_tools, vis = "pub")]
impl KastenServer {
    #[tool(
        description = "Keeps the PDF of a LaTeX document beside its root file, as one change. The app builds the document first if needed, so the KastenFlow app must be open. The PDF is always the app's own build. Gives back the path, page count and size. A locked document is refused; where the user reviews changes it waits (pending_review). Fix the errors latex_build reports first."
    )]
    async fn latex_export_pdf(
        &self,
        context: RequestContext<RoleServer>,
        Parameters(a): Parameters<LatexExportPdfArgs>,
    ) -> CallToolResult {
        let session = self.session(&context);
        self.run(move |k| tools::latex_export_pdf(k, &session, tools::Writes::Direct, a))
            .await
    }
}
