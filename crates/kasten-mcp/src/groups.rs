//! The tools by what they are for. An agent is not sent all of them: it gets
//! the few in `CORE`, which most requests need, and finds the others with
//! `find_tools` (tools/finding.rs), by words or by one of these groups. A
//! group's guide (how its tools are used together) comes with it, so nobody
//! reads about LaTeX who only wants a thought written down.
//!
//! Every tool is in one group; a test holds the table to the real list.

/// Tools for one kind of work.
pub(crate) struct Group {
    /// The word `find_tools` takes.
    pub name: &'static str,
    /// What it is for, in a line. The words in it are searched too.
    pub about: &'static str,
    pub tools: &'static [&'static str],
}

/// The slide tools are the deck engine's own list (`decks`), so its group names none here.
pub(crate) const SLIDES: &str = "slides";

pub(crate) const GROUPS: [Group; 11] = [
    Group {
        name: "notes",
        about: "Find, read, write, file and trash notes; the user's highlights; many changes at once; the rules for changing things",
        tools: &[
            "search",
            "list_highlights",
            "read_note",
            "list_notes",
            "find_duplicates",
            "capture",
            "create_note",
            "append",
            "replace_section",
            "propose_edit",
            "batch",
            "rename_note",
            "move_note",
            "duplicate_note",
            "merge_notes",
            "split_page",
            "trash_note",
            "list_trash",
            "restore_note",
            "get_selection",
            "skills",
        ],
    },
    Group {
        name: "pages",
        about: "Lay a page out: blocks, columns, callouts, toggles, tables, embeds, widgets (counter, clock, chart, calculator), living animations that show how something works, sub-pages, icon, cover, font, width, templates",
        tools: &[
            "read_page_blocks",
            "edit_page",
            "widget",
            "animation",
            "set_parent",
            "reorder_children",
            "set_note_meta",
            "list_templates",
            "apply_template",
            "create_template",
            "update_template",
        ],
    },
    Group {
        name: "days",
        about: "The journal, day by day, and to-dos with their dates",
        tools: &[
            "get_journal",
            "journal_append",
            "journal_day",
            "list_tasks",
            "set_task",
        ],
    },
    Group {
        name: "projects",
        about: "Projects: outline, organise and tidy one by a plan, status, health, next action, review, setups; Studios (a project page written as html, css and js)",
        tools: &[
            "list_projects",
            "project_outline",
            "organise_project",
            "create_project",
            "set_project_state",
            "list_setups",
            "save_project_setup",
            "studio",
        ],
    },
    Group {
        name: "tables",
        about: "Tags as databases: properties, rows, filters, views, formulas, kanban boards of notes; saved searches",
        tools: &[
            "query_tag",
            "update_props",
            "add_tags",
            "remove_tags",
            "list_tags",
            "update_tag_schema",
            "rename_tag",
            "set_tag_views",
            "set_view_order",
            "list_collections",
            "create_collection",
            "update_collection",
        ],
    },
    Group {
        name: "review",
        about: "Comments, history, undo, what agents did, how the server is doing",
        tools: &[
            "list_comments",
            "add_comment",
            "resolve_comment",
            "get_history",
            "list_sessions",
            "activity_digest",
            "undo_session",
            "server_status",
        ],
    },
    Group {
        name: "boards",
        about: "Whiteboards: cards, stickies, shapes, arrows, sections, brainstorming",
        tools: &[
            "list_boards",
            "read_board",
            "create_board",
            "add_to_board",
            "connect",
            "group_on_board",
            "board_edit",
            "rename_board",
            "move_board",
            "duplicate_board",
        ],
    },
    Group {
        name: SLIDES,
        about: "Slide decks, talks and presentations: make, change, check, draw, import and export PowerPoint",
        tools: &[],
    },
    Group {
        name: "diagrams",
        about: "Diagrams, flowcharts and architecture drawings (draw.io)",
        tools: &[
            "list_diagrams",
            "get_diagram",
            "create_diagram",
            "update_diagram",
            "trash_diagram",
            "diagram_describe",
            "diagram_find_shapes",
            "diagram_lint",
            "diagram_preview",
            "diagram_new",
            "diagram_edit",
            "diagram_export",
            "rename_diagram",
            "move_diagram",
            "duplicate_diagram",
        ],
    },
    Group {
        name: "latex",
        about: "LaTeX documents and papers: write, build, cite, figures; the user's references (bibliography)",
        tools: &[
            "latex_list",
            "latex_read",
            "latex_edit",
            "latex_build",
            "latex_create_document",
            "latex_write_file",
            "latex_append",
            "latex_delete_file",
            "latex_add_asset",
            "latex_cite",
            "latex_send_page",
            "latex_export_pdf",
            "diagram_to_latex_figure",
            "list_references",
            "add_reference",
        ],
    },
    Group {
        name: "smart",
        about: "Smart pages: live dashboards, trackers, maps, timelines and calendars of the user's notes, written as code",
        tools: &[
            "smart_create",
            "smart_read",
            "smart_edit",
            "smart_write_file",
            "smart_delete_file",
            "smart_check",
            "smart_render",
            "request_smart_pages",
        ],
    },
];

/// Which tools a connected agent is sent: the few in `CORE`, or every one the vault has.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub(crate) enum Sent {
    #[default]
    Few,
    All,
}

impl Sent {
    pub(crate) fn parse(word: &str) -> Option<Sent> {
        match word {
            "few" => Some(Sent::Few),
            "all" => Some(Sent::All),
            _ => None,
        }
    }

    pub(crate) fn word(self) -> &'static str {
        match self {
            Sent::Few => "few",
            Sent::All => "all",
        }
    }
}

/// The two tools that reach the rest. They belong to no group.
pub(crate) const FINDERS: [&str; 2] = ["find_tools", "use_tool"];

/// What an agent is sent when it does not get every tool: enough to find,
/// read, write and tidy notes, and the two that reach the others.
pub(crate) const CORE: [&str; 29] = [
    "search",
    "read_note",
    "read_page_blocks",
    "list_notes",
    "project_outline",
    "query_tag",
    "get_journal",
    "list_tasks",
    "get_selection",
    "skills",
    "edit_page",
    "widget",
    "replace_section",
    "append",
    "capture",
    "create_note",
    "journal_append",
    "set_task",
    "update_props",
    "add_tags",
    "rename_note",
    "move_note",
    "batch",
    "propose_edit",
    "trash_note",
    "undo_session",
    "list_projects",
    "find_tools",
    "use_tool",
];

/// The group with this name, as an agent may write it.
pub(crate) fn named(name: &str) -> Option<&'static Group> {
    let name = name.trim().to_lowercase();
    GROUPS.iter().find(|g| g.name == name)
}

/// The group a tool is in; none for the two that find the others.
pub(crate) fn of_tool(tool: &str) -> Option<&'static Group> {
    if crate::decks::is_tool(tool) {
        return named(SLIDES);
    }
    GROUPS.iter().find(|g| g.tools.contains(&tool))
}

/// How the tools of a group are used together, for a vault with these plugins on.
pub(crate) fn guide(group: &Group, diagrams: bool, latex: bool) -> String {
    match group.name {
        "notes" => crate::agent_guide::GUIDE.to_owned(),
        "pages" => format!(
            "{}\n\n{}",
            crate::page_instructions::MARKDOWN,
            crate::page_instructions::RECIPE
        ),
        SLIDES => crate::decks::instructions(),
        "diagrams" => crate::diagram_guide::guide(),
        "latex" if latex && diagrams => format!(
            "{}\n\n{}",
            crate::latex_instructions::LATEX,
            crate::latex_instructions::FIGURE
        ),
        "latex" => crate::latex_instructions::LATEX.to_owned(),
        "smart" => crate::smart_instructions::SMART.to_owned(),
        "projects" => "Set a project's status, health, next action and review days with `set_project_state`, or propose how it stands with its `standing`; `update_props` refuses them. A Studio is a project whose page you write whole as html, css and js: call `studio` with kind `help` first.".to_owned(),
        "boards" => "`read_board` with kind `help` says how to lay a board out. Make cards with `create_note`, put them on with `add_to_board`, link them with `connect`, and change the rest with the steps of `board_edit`.".to_owned(),
        _ => String::new(),
    }
}

/// The user's active skills for the work of a group (or of any, for a name that is none), in a line that names them.
pub(crate) fn skills_for(k: &kasten_core::Kasten, group: &str) -> Option<String> {
    const MOST: usize = 12;
    let place = match group {
        "notes" | "pages" | "days" | "smart" => Some("pages"),
        SLIDES => Some("slides"),
        "boards" => Some("boards"),
        "diagrams" => Some("diagrams"),
        "" => None,
        _ => return None,
    };
    let filter = kasten_core::skills::SkillFilter {
        active_only: true,
        for_: place.map(str::to_owned),
        ..Default::default()
    };
    let found = k
        .for_ai(|_| k.skills(&filter))
        .ok()
        .filter(|found| !found.is_empty())?;
    let names: Vec<String> = found
        .iter()
        .take(MOST)
        .map(|s| format!("“{}”", s.title))
        .collect();
    let more = if found.len() > MOST { " and more" } else { "" };
    Some(format!(
        "The user keeps skills for {}: {}{more}. Before you write, read them with `skills` (kind `read`) and follow them.",
        place.unwrap_or("you"),
        names.join(", ")
    ))
}

/// Everything an agent can be told: the first words and every group's guide.
#[cfg(test)]
pub(crate) fn everything_told() -> String {
    let guides = GROUPS.iter().map(|g| guide(g, true, true));
    std::iter::once(crate::server::FIRST.to_owned())
        .chain(guides)
        .collect::<Vec<_>>()
        .join("\n\n")
}

#[cfg(test)]
mod tests {
    use std::collections::BTreeSet;

    use super::*;
    use crate::tools::specs;

    #[test]
    fn every_tool_is_in_one_group_and_every_name_in_the_table_is_a_tool() {
        let real: BTreeSet<String> = specs().into_iter().map(|t| t.name).collect();
        let mut seen = BTreeSet::new();
        for tool in GROUPS.iter().flat_map(|g| g.tools) {
            assert!(real.contains(*tool), "{tool} is no tool");
            assert!(seen.insert(*tool), "{tool} is in two groups");
        }
        for tool in &real {
            assert!(
                of_tool(tool).is_some() || FINDERS.contains(&tool.as_str()),
                "{tool} is in no group"
            );
        }
        for tool in CORE {
            assert!(real.contains(tool), "{tool} is no tool");
        }
    }

    #[test]
    fn the_core_leaves_room_under_what_every_provider_takes() {
        // OpenAI refuses a request with more than 128 tools; some editors stop at 40.
        assert!(CORE.len() < 40);
    }
}
