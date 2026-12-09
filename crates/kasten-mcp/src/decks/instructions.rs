//! What the server tells an agent about decks when it connects: how a vault
//! keeps them and what Kasten does with an agent's changes, whether it can
//! see the slides, then the deck conventions, the elements, the lint rules
//! and the order of work, which are slides-core's and the same in every place
//! decks are served.

use slides_core::agent::{self, Facts};

use super::render;

/// What is different about decks in a vault.
const IN_A_VAULT: &str = "SLIDE DECKS
The vault also holds slide decks: .deck files in library/ or in a project's decks/ folder. The deck tools below change them with the editor's own operations, and the person can undo your whole session.
- Name a deck by the path list_decks shows (library/talk.deck) or by its title; leave it out when there is only one. deck_from_note starts a deck from a note.
- A person may have the deck open. Your change is made to the deck as it is when you write, and their edits are kept.
- Some changes wait for the person: every trash_deck, and a call that takes the slides you have removed or emptied (replace_deck counts what it replaces) in the last 10 minutes past 3 (the person sets the number); small calls do not get round it, and trusting a session does not lift it. The answer is {\"status\": \"pending_review\"}: nothing was changed, so say what waits and do not repeat it. Nothing is ever deleted.
- Pictures go to assets/ with add_asset. Limits (the person sets them): 10 MB each, and 30 pictures or 50 MB in 10 minutes. Citation keys are checked against the vault's .bib files.
- What you make or change in a deck is marked for the person, with a small star on each element and slide, until they accept it. You cannot take marks off; say which slides you changed.
- Until the vault has a deck only list_decks, create_deck, build_deck, deck_from_note, import_pptx and slides_help are listed.
";

/// Stands in the instructions for what `slides_help` carries.
const IN_HELP: &str = "COMPOSITE ELEMENTS (code, math, chat, token-probs, card-grid, citation, step-label, embed, video, chart, timer, qr) and the lint rules: call slides_help for each one's fields before you use them.\n\n";

/// Whether the agent can see the slides it builds, in this program.
fn seeing(facts: &Facts) -> &'static str {
    if facts.render {
        "- render_slide and render_grid draw slides as pictures, and render_diff a slide before and after a change: in the open KastenFlow app (it draws in its own window), or where Chrome, Chromium or Edge is installed. Draw one at a time. When a drawing fails you cannot see the slides just then: ask the person to open KastenFlow, use lint meanwhile, and say what you could not check. server_status says whether slides can be drawn here.\n"
    } else {
        "- This program does not draw slides, so you cannot see them. Lint is your eyes; tell the person what it could not check.\n"
    }
}

/// The deck conventions from slides-core's instructions: everything from the
/// description of a deck to the order of work. What it says of a folder, of
/// copies kept beside a deck and of the hash is about `slides mcp`.
fn conventions(all: &str) -> &str {
    match (all.find("THE DECK\n"), all.find("LIMITS\n")) {
        (Some(from), Some(to)) if from < to => &all[from..to],
        _ => all,
    }
}

/// `text` without the part from `from` up to `to`, which is put in `taken`.
fn without(text: &str, from: &str, to: &str, taken: &mut String) -> String {
    match (text.find(from), text.find(to)) {
        (Some(a), Some(b)) if a < b => {
            taken.push_str(&text[a..b]);
            format!("{}{}", &text[..a], &text[b..])
        }
        _ => text.to_owned(),
    }
}

/// The conventions in two: what every connection is told, and the reference (the composite elements and the lint
/// rules) that `slides_help` gives when a deck is to be built.
fn split(facts: &Facts) -> (String, String) {
    let all = agent::instructions_for(facts);
    let mut reference = String::new();
    let told = without(
        conventions(&all),
        "COMPOSITE ELEMENTS",
        "SLIDES THAT READ WELL",
        &mut reference,
    );
    let told = without(&told, "LINT (", "HOW TO WORK", &mut reference);
    (told, reference)
}

/// What `slides_help` answers in a vault: slides-core's order of work, then the reference.
pub(super) fn help(workflow: &str) -> String {
    format!("{workflow}\n{}", split(&render::facts()).1)
}

/// The deck part of the server's instructions for a program with these facts.
pub(crate) fn instructions_for(facts: &Facts) -> String {
    format!("{IN_A_VAULT}{}\n{IN_HELP}{}", seeing(facts), split(facts).0)
}

/// The deck part of the server's instructions for this program: what it can do
/// is worked out once per process, without starting a browser.
pub(crate) fn instructions() -> String {
    instructions_for(&render::facts())
}

#[cfg(test)]
mod tests {
    use super::*;

    const SEEING: Facts = Facts {
        render: true,
        diff: true,
    };
    const BLIND: Facts = Facts {
        render: false,
        diff: false,
    };

    #[test]
    fn the_conventions_come_from_slides_core_and_the_vault_notes_come_first() {
        let text = instructions_for(&SEEING);
        assert!(text.starts_with("SLIDE DECKS\n"));
        for phrase in [
            "16:9 960x540",
            "lint_deck",
            "create_deck",
            "HOW TO WORK",
            "COMPOSITE ELEMENTS",
            "pending_review",
            "list_decks",
            "deck_from_note",
            "small star on each element",
        ] {
            assert!(text.contains(phrase), "{phrase}");
        }
        assert!(
            text.len() < 20_000,
            "{} bytes are read on every connection",
            text.len()
        );
    }

    #[test]
    fn every_page_size_and_theme_is_named_and_the_tables_operations() {
        let text = instructions_for(&SEEING);
        for (name, w, h) in slides_core::resize::PAGE_SIZES {
            assert!(text.contains(&format!("{name} {w}x{h}")), "{name}");
        }
        for theme in slides_core::themes::all() {
            assert!(text.contains(&theme.name), "{}", theme.name);
        }
        for op in ["set_cells", "insert_rows", "merge_cells", "unmerge_cells"] {
            assert!(text.contains(op), "{op}");
        }
    }

    #[test]
    fn nothing_about_a_folder_of_decks_or_copies_beside_a_deck_is_left() {
        for facts in [SEEING, BLIND] {
            let text = instructions_for(&facts);
            assert!(
                !text.contains("saved as a copy beside"),
                "the hash paragraph is for folders"
            );
            assert!(
                !text.contains("LIMITS"),
                "slides mcp's limits are not this server's"
            );
            assert!(!text.contains("not available yet"), "{text}");
            assert!(!text.contains("not built yet"), "{text}");
        }
    }

    #[test]
    fn the_words_about_seeing_slides_follow_what_the_program_can_do() {
        let seeing = instructions_for(&SEEING);
        assert!(
            seeing.contains("render_slide and render_grid draw slides")
                && seeing.contains("Then look: render_slide")
                && seeing.contains("render_diff shows a slide before and after")
                && seeing.contains("open KastenFlow")
                && seeing.contains("server_status"),
            "{seeing}"
        );
        let blind = instructions_for(&BLIND);
        assert!(!blind.contains("render_slide"), "{blind}");
        assert!(!blind.contains("render_grid"), "{blind}");
        assert!(blind.contains("does not draw slides"), "{blind}");
        assert!(blind.contains("lint_deck"));
    }

    #[test]
    fn every_program_is_told_it_can_look_since_the_app_window_draws_when_there_is_no_browser() {
        assert_eq!(instructions(), instructions_for(&SEEING));
        assert_eq!(render::facts(), SEEING);
        assert!(instructions().contains("render_diff"));
    }
}
