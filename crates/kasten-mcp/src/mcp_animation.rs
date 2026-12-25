//! The `animation` tool over MCP: its description and schema for `tools/list`, run by its implementation in `tools`.
//! One tool with an `action`, so the tool list stays short.

use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};

use kasten_core::Instant;
use kasten_core::agent::Session;
use rmcp::handler::server::wrapper::Parameters;
use rmcp::model::{CallToolResult, ContentBlock};
use rmcp::service::{RequestContext, RoleServer};
use rmcp::{tool, tool_router};
use slides_core::agent::base64_encode;

use crate::params_animation::{AnimationAction, AnimationArgs};
use crate::server::{KastenServer, done, failed};
use crate::tools;

#[tool_router(router = animation_tools, vis = "pub")]
impl KastenServer {
    #[tool(
        description = "Animations people can step through and drag, on pages and slides: a small JavaScript program kept as a picture. `help` first (how to write one; examples). `make` writes one and puts it on a page or slide; `change` edits it; `look` shows it. New code waits for the person's \"Allow to run\"; then you get mistakes, warnings and pictures: fix what they show."
    )]
    async fn animation(
        &self,
        context: RequestContext<RoleServer>,
        Parameters(a): Parameters<AnimationArgs>,
    ) -> CallToolResult {
        // Looking is not the session's work, so it starts none.
        let session = match a.action {
            AnimationAction::Make | AnimationAction::Change => self.session(&context),
            AnimationAction::Help | AnimationAction::Look => self
                .peek_session(&context)
                .unwrap_or_else(|| Session::start("agent", Instant::now())),
        };
        let kasten = Arc::clone(&self.kasten);
        // The client may withdraw the request while the program waits to be run.
        let withdrawn = Arc::new(AtomicBool::new(false));
        let watch = {
            let (token, withdrawn) = (context.ct.clone(), Arc::clone(&withdrawn));
            tokio::spawn(async move {
                token.cancelled().await;
                withdrawn.store(true, Ordering::SeqCst);
            })
        };
        let direct = tools::Writes::Direct;
        let work = move || tools::animation(&kasten, &session, direct, Some(&withdrawn), a);
        let worked = tokio::task::spawn_blocking(work).await;
        watch.abort();
        match worked {
            Ok(Ok(called)) => {
                let mut result = done(&called.value);
                result.content.extend(
                    called
                        .images
                        .into_iter()
                        .map(|image| ContentBlock::image(base64_encode(&image.bytes), image.mime)),
                );
                result
            }
            Ok(Err(err)) => failed(err),
            Err(err) => failed(format!("The operation stopped: {err}")),
        }
    }
}
