//! The smart page tools over MCP: their descriptions and schemas for
//! `tools/list`, each run by its implementation in `tools`. A smart page is a
//! page with `layout: smart` and a folder of code beside it, which the app runs
//! in place of the page's text. They are the Smart pages plugin's: listed only
//! while smart pages are on (the vault's plugin, or a project that says on),
//! and then `request_smart_pages` is the one tool listed in their place. They
//! only work on files, and the page itself runs in the app.

use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};

use rmcp::handler::server::wrapper::Parameters;
use rmcp::model::{CallToolResult, ContentBlock};
use rmcp::service::{RequestContext, RoleServer};
use rmcp::{tool, tool_router};

use crate::params_smart::*;
use crate::server::{KastenServer, done, failed};
use crate::tools;

/// The one smart page tool an agent is offered while smart pages are off.
#[tool_router(router = smart_request_tools, vis = "pub")]
impl KastenServer {
    #[tool(
        description = "Smart pages are off, so their tools are not listed. Asks the person to turn them on: give a short reason (what you would make and why a normal page will not do), and a project if you need them only there. It makes nothing and turns nothing on; the request waits for the person's review in every mode. If they decline, go on with normal pages, tables, boards and diagrams. Ask once."
    )]
    async fn request_smart_pages(
        &self,
        context: RequestContext<RoleServer>,
        Parameters(a): Parameters<RequestSmartPagesArgs>,
    ) -> CallToolResult {
        let session = self.session(&context);
        self.run(move |k| tools::request_smart_pages(k, &session, tools::Writes::Direct, a))
            .await
    }
}

#[tool_router(router = smart_tools, vis = "pub")]
impl KastenServer {
    #[tool(
        description = "Makes a smart page: a page with its own code that the app runs in place of the page's text, to show live views of the user's notes. Send the files (text only, an index.html among them, at most 200 KB together) and the queries it reads by name; a smart.yaml is made for you. Give settings for what the user may want to change without code, and into (with after) to show it in a page they already have, in the same change. One change, one undo; in Review mode it waits as one proposal. Run smart_check afterwards."
    )]
    async fn smart_create(
        &self,
        context: RequestContext<RoleServer>,
        Parameters(a): Parameters<SmartCreateArgs>,
    ) -> CallToolResult {
        let session = self.session(&context);
        self.run(move |k| tools::smart_create(k, &session, tools::Writes::Direct, a))
            .await
    }

    #[tool(
        description = "Reads a smart page: each file with its hash (and text, up to a size), the manifest, its settings with the values the user chose, the last errors the page reported in the app, and the data its queries return now. Send a hash back as base_hash when you change a file. Use file to read one whole.",
        annotations(read_only_hint = true)
    )]
    async fn smart_read(&self, Parameters(a): Parameters<SmartReadArgs>) -> CallToolResult {
        self.run(move |k| tools::smart_read(k, a)).await
    }

    #[tool(
        description = "Changes one file of a smart page with steps: replace one piece of text (it must be in the file once), or rewrite the whole file. base_hash must be the hash smart_read gave: if the file changed since, nothing is written, so read it again. Send line feeds; a file with mixed line endings must match exactly. A locked page is refused; in Review mode the change waits (pending_review)."
    )]
    async fn smart_edit(
        &self,
        context: RequestContext<RoleServer>,
        Parameters(a): Parameters<SmartEditArgs>,
    ) -> CallToolResult {
        let session = self.session(&context);
        self.run(move |k| tools::smart_edit(k, &session, tools::Writes::Direct, a))
            .await
    }

    #[tool(
        description = "Writes one whole text file of a smart page: a new file, or a file that is there when you send its hash as base_hash. At most 200 KB; html, js, css, json, svg and txt files, and smart.yaml. A person adds pictures. For a small change to a big file use smart_edit."
    )]
    async fn smart_write_file(
        &self,
        context: RequestContext<RoleServer>,
        Parameters(a): Parameters<SmartWriteFileArgs>,
    ) -> CallToolResult {
        let session = self.session(&context);
        self.run(move |k| tools::smart_write_file(k, &session, tools::Writes::Direct, a))
            .await
    }

    #[tool(
        description = "Takes one file out of a smart page. It goes to the trash, where the user can put it back; nothing is deleted for good."
    )]
    async fn smart_delete_file(
        &self,
        context: RequestContext<RoleServer>,
        Parameters(a): Parameters<SmartDeleteFileArgs>,
    ) -> CallToolResult {
        let session = self.session(&context);
        self.run(move |k| tools::smart_delete_file(k, &session, tools::Writes::Direct, a))
            .await
    }

    #[tool(
        description = "Checks a smart page's files and says what to fix (unclosed HTML, network use, missing files, queries that do not fit their tag, size limits). A text check: it does not run the page and can miss script errors.",
        annotations(read_only_hint = true)
    )]
    async fn smart_check(&self, Parameters(a): Parameters<SmartCheckArgs>) -> CallToolResult {
        self.run(move |k| tools::smart_check(k, a)).await
    }

    #[tool(
        description = "Draws a smart page as it looks now: a picture, plus the text that stood on it and the errors it made. It runs the page in a sealed browser with no network, on what you may read; nothing can be changed from it, so buttons and saves are not tried. width shows a narrow window, theme dark the dark look. Where it cannot draw (no Chrome, Chromium or Edge here, or code that never stops) it answers drawn: false with the reason and a description, which is not an error.",
        annotations(read_only_hint = true)
    )]
    async fn smart_render(
        &self,
        context: RequestContext<RoleServer>,
        Parameters(a): Parameters<SmartRenderArgs>,
    ) -> CallToolResult {
        let kasten = Arc::clone(&self.kasten);
        // The client may withdraw the request while the picture is being taken.
        let withdrawn = Arc::new(AtomicBool::new(false));
        let watch = {
            let (withdrawn, token) = (Arc::clone(&withdrawn), context.ct.clone());
            tokio::spawn(async move {
                token.cancelled().await;
                withdrawn.store(true, Ordering::SeqCst);
            })
        };
        let work = move || tools::smart_render(&kasten, a, Some(&withdrawn));
        let result = tokio::task::spawn_blocking(work).await;
        watch.abort();
        match result {
            Ok(Ok(called)) => {
                let mut answer = done(&called.value);
                for (kind, data) in called.pictures() {
                    answer.content.push(ContentBlock::image(data, kind));
                }
                answer
            }
            Ok(Err(err)) => failed(err),
            Err(err) => failed(format!("The operation stopped: {err}")),
        }
    }
}
