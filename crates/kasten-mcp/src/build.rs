//! Which build of the server an agent is talking to. A coding agent starts its server once and keeps it, so after the
//! app is updated it can go on offering the old tool list. The build says what it ships (a count of tools and a hash
//! of their names), in `server_status`, in the version it announces, and in a small file each connection leaves in
//! the vault's cache for the app to compare with its own build.

use std::sync::{Arc, OnceLock};

use kasten_core::agent::{McpSeen, save_mcp_seen};
use kasten_core::{Instant, Kasten, content_hash};
use serde_json::{Value, json};

use crate::groups::Sent;
use crate::plugins::plugin_tools;
use crate::server::{KastenServer, instructions_of};

/// What this program ships: every tool it has, whatever a vault lists of them.
struct Shipped {
    tools: usize,
    router_hash: String,
}

fn shipped_build() -> &'static Shipped {
    static BUILD: OnceLock<Shipped> = OnceLock::new();
    BUILD.get_or_init(|| {
        let names = sorted_names(&KastenServer::router());
        Shipped {
            tools: names.len(),
            router_hash: names_hash(&names),
        }
    })
}

fn sorted_names(
    router: &rmcp::handler::server::router::tool::ToolRouter<KastenServer>,
) -> Vec<String> {
    let mut names: Vec<String> = router
        .list_all()
        .into_iter()
        .map(|tool| tool.name.into_owned())
        .collect();
    names.sort();
    names
}

fn names_hash(names: &[String]) -> String {
    content_hash(&names.join("\n"))
}

/// The count of tools this program ships and the hash of their names: what the app compares an agent's last
/// connection with.
pub fn shipped() -> (usize, String) {
    let build = shipped_build();
    (build.tools, build.router_hash.clone())
}

/// The version the server announces: the app's version and the first digits of the router hash.
pub fn announced_version() -> String {
    format!(
        "{}+r{}",
        kasten_core::VERSION,
        &shipped_build().router_hash[..8]
    )
}

/// The `build` block of `server_status`. `tools` and `router_hash` are the program's; `tools_hash` is of what this vault
/// offers now (plugins and decks change it), and `instructions_hash` of what the server tells an agent on connecting.
pub(crate) fn block(kasten: &Kasten, transport: &str, sent: Option<Sent>) -> Value {
    let (tools, router_hash) = shipped();
    let listed = KastenServer::listed(
        kasten,
        &KastenServer::core_router(),
        &plugin_tools(),
        &KastenServer::slides_more_tools(),
    );
    json!({
        "version": kasten_core::VERSION,
        "announced": announced_version(),
        "tools": tools,
        "router_hash": router_hash,
        "tools_hash": names_hash(&sorted_names(&listed)),
        "instructions_hash": content_hash(&instructions_of(kasten, sent.unwrap_or_default())),
        "transport": transport,
    })
}

/// Leaves the build a client was offered in the cache. Best effort: a vault that cannot be written to is no reason
/// to refuse the client.
pub(crate) fn record_connection(kasten: &Arc<Kasten>, client: &str) {
    let (tools, router_hash) = shipped();
    let _ = save_mcp_seen(
        kasten.root(),
        &McpSeen {
            version: kasten_core::VERSION.to_owned(),
            tools,
            router_hash,
            client: client.to_owned(),
            seen_at: Instant::now().millis,
        },
    );
}
