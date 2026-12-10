//! The tools that draw and check diagrams over MCP: their descriptions and
//! schemas for `tools/list`, each run by its implementation in `tools`.

use rmcp::handler::server::wrapper::Parameters;
use rmcp::model::CallToolResult;
use rmcp::service::{RequestContext, RoleServer};
use rmcp::{tool, tool_router};

use crate::params_diagram::*;
use crate::server::KastenServer;
use crate::tools::{self, Writes};

#[tool_router(router = diagram_ai_tools, vis = "pub")]
impl KastenServer {
    #[tool(
        description = "A diagram in words and cells: each node with label, kind and page coordinates (x, y, width, height), edges, groups, free room, lint findings and whether its picture is up to date. Read it before changing a diagram; diagram_edit uses its ids and coordinates.",
        annotations(read_only_hint = true)
    )]
    async fn diagram_describe(&self, Parameters(a): Parameters<DiagramPageArgs>) -> CallToolResult {
        self.run(move |k| tools::diagram_describe(k, a)).await
    }

    #[tool(
        description = "Finds draw.io shapes by name (AWS, Azure, Kubernetes, flowchart, UML, ER, BPMN, network, Cisco, ArchiMate), so a style is never written by hand. Each result has a key such as aws4.lambda for add_node{shape: key}. With no query it lists the libraries. Matching templates come back too.",
        annotations(read_only_hint = true)
    )]
    async fn diagram_find_shapes(
        &self,
        Parameters(a): Parameters<FindShapesArgs>,
    ) -> CallToolResult {
        self.run(move |_| tools::diagram_find_shapes(a)).await
    }

    #[tool(
        description = "Checks a diagram: overlaps, arrows to nothing, crossing edges, missing or long labels, too many nodes, boxes off the grid or page, uneven sizes, tiny or low-contrast text, missing title or legend, unsafe links and outside pictures. Each finding has the cell, a message and a hint. Fix errors and warnings, then check again.",
        annotations(read_only_hint = true)
    )]
    async fn diagram_lint(&self, Parameters(a): Parameters<DiagramPageArgs>) -> CallToolResult {
        self.run(move |k| tools::diagram_lint(k, a)).await
    }

    #[tool(
        description = "A diagram as SVG text: the editor's own picture when current, else a draft (library icons are drawn as labelled boxes and listed in warnings). Use it to check the layout.",
        annotations(read_only_hint = true)
    )]
    async fn diagram_preview(&self, Parameters(a): Parameters<DiagramPageArgs>) -> CallToolResult {
        self.run(move |k| tools::diagram_preview(k, Writes::Direct, a))
            .await
    }

    #[tool(
        description = "Makes a new diagram from a description, laid out and ready, with a draft picture. Give exactly one of: spec (JSON: nodes with id, label and kind or shape, groups, edges with from, to, label, kind), mermaid (a flowchart), or template (c4-context, c4-container, c4-component, three-tier, event-driven, ci-cd, data-pipeline, network, sequence, er). Kinds come from the preset (architecture-light: service, database, cache, queue, storage, actor, client, gateway, external, worker, cloud; edges sync, async, data, both, depends, line; groups container, boundary, lane). Returns the path, ids made and lint findings. Change it with diagram_edit."
    )]
    async fn diagram_new(
        &self,
        context: RequestContext<RoleServer>,
        Parameters(a): Parameters<NewDiagramArgs>,
    ) -> CallToolResult {
        let session = self.session(&context);
        self.run(move |k| tools::diagram_new(k, &session, Writes::Direct, a))
            .await
    }

    #[tool(
        description = "Changes a diagram with typed steps, in order (at most 200): add_node, add_edge, update, move, resize, restyle, group, ungroup, delete, set_page, add_page, layout. Nothing is sent as XML. Steps run on the diagram as it is now, so a person's edits are kept; a step naming a missing cell says so. Coordinates are page coordinates from diagram_describe; add_node with near and side puts a box beside another; layout tidies a page or group. Taking out or moving most boxes waits for review (pending_review). Returns the path, status, new hash, ids made, lint findings and picture: draft."
    )]
    async fn diagram_edit(
        &self,
        context: RequestContext<RoleServer>,
        Parameters(a): Parameters<EditDiagramArgs>,
    ) -> CallToolResult {
        let session = self.session(&context);
        self.run(move |k| tools::diagram_edit(k, &session, Writes::Direct, a))
            .await
    }

    #[tool(
        description = "Keeps a diagram's picture in the vault's assets folder as SVG, ready for a note (![](path)) or a slide: the editor's picture when current, else the draft. With format png the app draws a PNG instead, so the app must be open. For a LaTeX figure use diagram_to_latex_figure."
    )]
    async fn diagram_export(
        &self,
        context: RequestContext<RoleServer>,
        Parameters(a): Parameters<ExportDiagramArgs>,
    ) -> CallToolResult {
        let session = self.session(&context);
        self.run(move |k| tools::diagram_export(k, &session, Writes::Direct, a))
            .await
    }
}
