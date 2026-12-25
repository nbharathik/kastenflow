//! The tools in groups, by what they work on, and the core set that is always
//! sent. A tool's group follows from its name, so a new tool is in one from
//! the day it is added.

use kasten_mcp::tools::ToolSpec;

/// The tools a chat needs most, the most needed first: a small model gets as
/// many from the top as it has room for.
pub const CORE: &[&str] = &[
    "search",
    "read_note",
    "append",
    "create_note",
    "list_notes",
    "replace_section",
    "propose_edit",
    "list_projects",
    "get_journal",
    "journal_append",
    "list_tasks",
    "set_task",
    "capture",
    "update_plan",
    "query_tag",
    "list_tags",
    "add_tags",
    "update_props",
    "set_note_meta",
    "read_page_blocks",
    "edit_page",
    "rename_note",
    "move_note",
    "trash_note",
    "create_project",
    "list_boards",
    "read_board",
    "add_to_board",
    "create_board",
    "connect",
    "list_decks",
    "get_outline",
    "get_slide",
    "list_diagrams",
    "get_diagram",
    "latex_list",
    "latex_read",
    "list_references",
    "add_citation",
    "list_templates",
    "undo_session",
    "batch",
];

/// The groups with what each is for, in the order they are named.
const GROUPS: &[(&str, &str)] = &[
    ("notes", "pages, cards, journal, tasks, tags, projects"),
    ("boards", "whiteboards"),
    ("slides", "slide decks"),
    ("diagrams", "diagrams"),
    ("latex", "LaTeX documents"),
    ("smart", "smart pages and studio"),
    ("app", "history, skills, setups"),
];

const APP: &[&str] = &[
    "activity_digest",
    "get_history",
    "list_sessions",
    "list_setups",
    "render_diff",
    "save_project_setup",
    "server_status",
    "skills",
    "undo_session",
];

const SLIDES: &[&str] = &[
    "add_asset",
    "add_elements",
    "align_elements",
    "apply_layout",
    "apply_theme",
    "clear_cells",
    "delete_columns",
    "delete_elements",
    "delete_rows",
    "distribute_elements",
    "distribute_table",
    "duplicate_elements",
    "edit_theme",
    "expand_composite",
    "export",
    "format_paragraphs",
    "get_outline",
    "get_selection",
    "get_theme",
    "group_elements",
    "insert_columns",
    "insert_rows",
    "list_layouts",
    "merge_cells",
    "patch_elements",
    "place_code_picture",
    "place_diagram",
    "place_image",
    "render_grid",
    "reorder_children",
    "reorder_elements",
    "replace_all",
    "replace_asset",
    "replace_picture",
    "rerun_code_pictures",
    "resize_table_column",
    "run_code_picture",
    "search_assets",
    "transform_elements",
    "ungroup_element",
    "unmerge_cells",
    "update_elements",
];

/// `set_` tools that are about notes; the others are about slides.
const SET_NOTES: &[&str] = &[
    "set_note_meta",
    "set_parent",
    "set_project_state",
    "set_tag_views",
    "set_task",
    "set_view_order",
];

/// The group of a tool.
pub fn of(name: &str) -> &'static str {
    let has = |part: &str| name.contains(part);
    if APP.contains(&name) {
        "app"
    } else if has("latex") {
        "latex"
    } else if SLIDES.contains(&name) || has("slide") || has("deck") || has("pptx") {
        "slides"
    } else if has("diagram") {
        "diagrams"
    } else if has("board") || name == "connect" {
        "boards"
    } else if has("smart") || has("studio") {
        "smart"
    } else if name.starts_with("set_") && !SET_NOTES.contains(&name) {
        "slides"
    } else {
        "notes"
    }
}

/// The groups these tools are in.
pub fn names(all: &[ToolSpec]) -> Vec<&'static str> {
    GROUPS
        .iter()
        .map(|(name, _)| *name)
        .filter(|name| all.iter().any(|tool| of(&tool.name) == *name))
        .collect()
}

/// The same, with what each is for.
pub fn described(all: &[ToolSpec]) -> String {
    let there = names(all);
    GROUPS
        .iter()
        .filter(|(name, _)| there.contains(name))
        .map(|(name, what)| format!("{name}: {what}"))
        .collect::<Vec<_>>()
        .join("; ")
}

/// Words that say nothing about which tool is meant.
const EMPTY_WORDS: &[&str] = &[
    "the", "and", "for", "with", "from", "into", "all", "tool", "tools", "want", "that", "this",
];

/// The places in `among` whose tools match the words of `query`, the best
/// first: a word in the name counts more than one in the description.
pub fn matching(all: &[ToolSpec], among: &[usize], query: &str) -> Vec<usize> {
    let words: Vec<String> = query
        .split(|c: char| !c.is_alphanumeric())
        .filter(|w| w.len() > 2 && !EMPTY_WORDS.contains(w))
        // "tables" finds "table".
        .map(|w| w.strip_suffix('s').unwrap_or(w).to_owned())
        .collect();
    let mut scored: Vec<(usize, usize)> = among
        .iter()
        .map(|&at| {
            let about = all[at].description.to_lowercase();
            let score = words
                .iter()
                .map(|w| 4 * usize::from(all[at].name.contains(w)) + usize::from(about.contains(w)))
                .sum();
            (score, at)
        })
        .filter(|(score, _)| *score > 0)
        .collect();
    scored.sort_by_key(|(score, at)| (std::cmp::Reverse(*score), *at));
    scored.into_iter().map(|(_, at)| at).collect()
}

/// The groups that the things attached to a message belong to.
pub fn of_context(text: &str) -> Vec<&'static str> {
    let Some(end) = text.find("</context>") else {
        return Vec::new();
    };
    let block = &text[..end];
    [
        ("<slide", "slides"),
        ("<deck", "slides"),
        ("<diagram", "diagrams"),
        ("<board", "boards"),
        ("<latex", "latex"),
    ]
    .into_iter()
    .filter(|(tag, _)| block.contains(tag))
    .map(|(_, group)| group)
    .collect()
}
