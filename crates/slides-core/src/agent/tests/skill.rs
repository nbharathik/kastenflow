//! The skill for making slides is written by hand, so it is held to the engine: it names only tools and operations there
//! are, the ones a deck is made with, and every ready-made design with the entries it takes.

use std::collections::BTreeSet;

use super::super::tools;
use crate::lint::RULES;
use crate::parts::PartKind;
use crate::{ops, themes};

fn skill() -> String {
    include_str!("../../../../../skills/kasten-slides/SKILL.md").replace("\r\n", "\n")
}

/// The words in backticks that look like the name of a tool or an operation: small letters and an underscore.
fn named(text: &str) -> BTreeSet<String> {
    text.split('`')
        .skip(1)
        .step_by(2)
        .filter(|w| w.contains('_') && w.chars().all(|c| c.is_ascii_lowercase() || c == '_'))
        .map(str::to_owned)
        .collect()
}

#[test]
fn it_names_only_tools_and_operations_there_are_and_the_ones_a_deck_is_made_with() {
    let text = skill().replace("```", "");
    let tools: BTreeSet<String> = tools().into_iter().map(|t| t.name).collect();
    // These are the vault's own.
    let known = |w: &String| {
        tools.contains(w)
            || ops::names().contains(&w.as_str())
            || ["deck_from_note", "find_tools", "use_tool"].contains(&w.as_str())
    };
    let unknown: Vec<String> = named(&text).into_iter().filter(|w| !known(w)).collect();
    assert!(unknown.is_empty(), "no such tool: {unknown:?}");
    for tool in [
        "slides_help",
        "build_deck",
        "create_deck",
        "render_grid",
        "render_slide",
        "render_diff",
        "lint_deck",
        "place_image",
        "place_diagram",
        "add_diagram",
        "set_chart_data",
        "add_part",
        "rearrange_slide",
        "set_notes",
    ] {
        assert!(text.contains(&format!("`{tool}`")), "{tool}");
    }
}

#[test]
fn it_lists_every_design_with_the_most_entries_it_takes_and_real_themes_and_rules() {
    let text = skill();
    for kind in PartKind::ALL {
        let name = serde_json::to_value(kind).unwrap();
        let row = format!("| `{}` | ", name.as_str().unwrap());
        let line = text.lines().find(|l| l.starts_with(&row));
        let line = line.unwrap_or_else(|| panic!("{name} is not in the table"));
        assert!(line.contains(&kind.most().to_string()), "{line}");
    }
    for name in ["Classic", "Report", "Academic", "Lecture"] {
        assert!(
            themes::by_name(name).is_some() && text.contains(name),
            "{name}"
        );
    }
    for rule in ["half-empty", "same-layout", "only-bullets", "repeats-title"] {
        assert!(RULES.iter().any(|r| r.name == rule), "{rule}");
    }
}
