//! The tools that put a picture, a citation and a page into a LaTeX document,
//! over MCP. They belong to the LaTeX plugin with the others
//! (`mcp_latex.rs`), and are listed only while it is on.

use rmcp::handler::server::wrapper::Parameters;
use rmcp::model::CallToolResult;
use rmcp::service::{RequestContext, RoleServer};
use rmcp::{tool, tool_router};

use crate::params_latex_more::*;
use crate::server::KastenServer;
use crate::tools;

#[tool_router(router = latex_more_tools, vis = "pub")]
impl KastenServer {
    #[tool(
        description = "Puts a picture (base64, or one in the vault) in a LaTeX document's figures folder and gives back the path for \\includegraphics. Use PNG, JPG or PDF: TeX cannot use SVG. KastenFlow never runs Python or any program, so make charts yourself. A locked document or too big a picture is refused."
    )]
    async fn latex_add_asset(
        &self,
        context: RequestContext<RoleServer>,
        Parameters(a): Parameters<LatexAddAssetArgs>,
    ) -> CallToolResult {
        let session = self.session(&context);
        self.run(move |k| tools::latex_add_asset(k, &session, tools::Writes::Direct, a))
            .await
    }

    #[tool(
        description = "Writes \\cite{key} at the end of the paragraph holding `at` (or of the file's text) and keeps the entry in references.bib once. Unknown keys (see list_references) and locked documents are refused. Waits for review where the user reviews changes."
    )]
    async fn latex_cite(
        &self,
        context: RequestContext<RoleServer>,
        Parameters(a): Parameters<LatexCiteArgs>,
    ) -> CallToolResult {
        let session = self.session(&context);
        self.run(move |k| tools::latex_cite(k, &session, tools::Writes::Direct, a))
            .await
    }

    #[tool(
        description = "Sends a page, or one section, to LaTeX as the app's Send to LaTeX does: the text is converted (special characters escaped, [@key] citations kept as \\cite), then added at the end of the root file of the document in doc, or made into a new document (title, template, project). A locked document is refused; where the user reviews changes it waits (pending_review)."
    )]
    async fn latex_send_page(
        &self,
        context: RequestContext<RoleServer>,
        Parameters(a): Parameters<LatexSendPageArgs>,
    ) -> CallToolResult {
        let session = self.session(&context);
        self.run(move |k| tools::latex_send_page(k, &session, tools::Writes::Direct, a))
            .await
    }
}
