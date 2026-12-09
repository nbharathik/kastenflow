//! What the server tells an agent about diagrams when it connects: the order of work, the steps, and the names in the
//! style catalogue. The names are read from the catalogue, so what an agent is told is what the tools accept; the
//! `kasten-diagrams` skill carries the long form, with what each kind is for.

use kasten_core::diagrams::presets;
use kasten_core::diagrams::spec::templates;

const WORK: &str = "\
# Drawing diagrams

Draw with the typed tools, never with draw.io XML or a style of your own.
1. `diagram_new` from a `spec` (JSON: nodes, groups, edges), a `mermaid` flowchart or a `template` (TEMPLATES).
2. `diagram_describe` before changing: ids, places, free room, findings. A person may have moved things.
3. `diagram_edit` with steps, run on the diagram as it is, so a person's edits are kept. A step naming a missing cell fails and nothing is written. A layout that moves most of a hand-arranged diagram waits for review.
4. `diagram_lint` and fix; `diagram_preview` shows it as SVG text; `diagram_export` keeps a picture in assets/.
`diagram_find_shapes` finds the editor's icons (use the key as `shape`). `get_diagram`, `create_diagram` and `update_diagram` work on raw XML, only for files you were given. `trash_diagram` always waits for the person.

Steps are objects with an `op`: `add_node{id, label?, kind? | shape?, x?, y?, w?, h?, group?, near?, side?, set?}`, `add_edge{from, to, label?, kind?, id?, waypoints?}`, `update{id, label?, kind?, set?, unset?}`, `move{id, x? y? | dx? dy?, group?}`, `resize{id, w?, h?}`, `restyle{ids, token? | kind?, set?, unset?}`, `group{id, label?, members[], kind?, padding?}`, `ungroup{id}`, `delete{ids}`, `set_page{page, name?, width?, height?}`, `add_page{name}`, `layout{scope?, direction?: LR | TB, spacing?: compact | normal | wide}`. `side` is right, left, above or below. At most 200 steps and 500 new cells a call.

Good diagrams: at most 40 nodes a page; labels of one to four plain words; short stable ids; group what belongs together; colour with a `token` (COLOURS) so one colour means one kind, never by fillColor; place new boxes with `near` rather than laying out a hand-arranged diagram again.
";

/// The guide: the work, then each preset's kinds by name.
pub(crate) fn guide() -> String {
    let colours: Vec<&str> = presets::SWATCHES.iter().map(|s| s.name).collect();
    let ids: Vec<&str> = templates().iter().map(|t| t.id).collect();
    let mut out = WORK
        .replace("TEMPLATES", &ids.join(", "))
        .replace("COLOURS", &colours.join(", "));
    out.push_str(&format!(
        "\nKinds by `preset` (default `{}`); another kind is refused:\n",
        presets::DEFAULT
    ));
    for p in presets::all() {
        out.push_str(&format!(
            "- `{}`: nodes {}; edges {}",
            p.id,
            p.nodes.join(", "),
            p.edges.join(", ")
        ));
        if !p.groups.is_empty() {
            out.push_str(&format!("; groups {}", p.groups.join(", ")));
        }
        out.push('\n');
    }
    out
}
