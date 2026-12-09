//! The tools that make LaTeX documents and write, add to and take out their
//! files, over MCP. They belong to the LaTeX plugin with the others
//! (`mcp_latex.rs`), and are listed only while it is on.

use rmcp::handler::server::wrapper::Parameters;
use rmcp::model::CallToolResult;
use rmcp::service::{RequestContext, RoleServer};
use rmcp::{tool, tool_router};

use crate::params_latex_files::*;
use crate::server::KastenServer;
use crate::tools;

#[tool_router(router = latex_file_tools, vis = "pub")]
impl KastenServer {
    #[tool(
        description = "Starts a new LaTeX document: a folder with a root file made from a template (article, report or beamer; article by default), in a project or the library. A taken name gets a number. Gives back the folder and root file; add files with latex_write_file. Where the user reviews changes, it waits (pending_review)."
    )]
    async fn latex_create_document(
        &self,
        context: RequestContext<RoleServer>,
        Parameters(a): Parameters<LatexCreateDocumentArgs>,
    ) -> CallToolResult {
        let session = self.session(&context);
        self.run(move |k| tools::latex_create_document(k, &session, tools::Writes::Direct, a))
            .await
    }

    #[tool(
        description = "Writes a whole LaTeX source file (.tex, .sty, .cls, .bst or .bib) in the document's folder or below it. Leave base_hash out to make a new file, which must not exist yet. To replace a file, send the hash latex_read gave as base_hash: if it changed since, nothing is written, so read it again. A locked document is refused; a rewrite that takes out much waits for review (pending_review). For a small change use latex_edit."
    )]
    async fn latex_write_file(
        &self,
        context: RequestContext<RoleServer>,
        Parameters(a): Parameters<LatexWriteFileArgs>,
    ) -> CallToolResult {
        let session = self.session(&context);
        self.run(move |k| tools::latex_write_file(k, &session, tools::Writes::Direct, a))
            .await
    }

    #[tool(
        description = "Adds text to a LaTeX source file: at its end, or right after a piece of text you name in after (it must be in the file once). The end of the root file is after \\end{document}, so give after to add inside the document. base_hash must be the hash latex_read gave: if the file changed since, nothing is written. Windows line breaks are kept. A locked document is refused."
    )]
    async fn latex_append(
        &self,
        context: RequestContext<RoleServer>,
        Parameters(a): Parameters<LatexAppendArgs>,
    ) -> CallToolResult {
        let session = self.session(&context);
        self.run(move |k| tools::latex_append(k, &session, tools::Writes::Direct, a))
            .await
    }

    #[tool(
        description = "Moves a LaTeX source file to the trash, where the user can put it back; nothing is deleted for good. Taking out the root file waits for review (pending_review). A locked document is refused."
    )]
    async fn latex_delete_file(
        &self,
        context: RequestContext<RoleServer>,
        Parameters(a): Parameters<LatexDeleteFileArgs>,
    ) -> CallToolResult {
        let session = self.session(&context);
        self.run(move |k| tools::latex_delete_file(k, &session, tools::Writes::Direct, a))
            .await
    }
}
