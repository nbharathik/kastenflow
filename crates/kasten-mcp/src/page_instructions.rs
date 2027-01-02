//! What agents are told about pages: what a page can hold and how it is
//! written (`MARKDOWN`), and the "Building a dashboard page" recipe
//! (`RECIPE`). The same texts are in the `kasten` skill; a test keeps them
//! equal and keeps every step name in them a real step of `edit_page`.

/// Everything a page can hold, as it is written.
pub const MARKDOWN: &str = "## What a page can hold

A page is Markdown, one block after another with a blank line between. Beside headings, lists, quotes, code and tables:

- **Links:** `[[Title]]`, `[[Title#Heading]]`, `[[Title|other words]]`; `[[2026-10-02]]` is a day of the journal. When two notes share a title: `[[path/of/the/note|Title]]`.
- **Embeds**, each on a line of its own: `![[Title]]` a note, `![[tags/projects.yaml#Board]]` a tag's view, `![[Trip#view:Board]]` a project's, `![[plan.canvas]]` a whiteboard, `![[flow.drawio]]` a diagram, `![[talk.deck]]` slides, `![](../assets/photo.png)` a picture.
- **To-dos:** `- [ ] Call the bank @2026-10-02 14:30`; `- [ ] Water the plants every monday @2026-10-05` comes back when it is ticked.
- **Callout:** `> [!tip] A title` with `> ` before each line. Kinds: note, tip, info, warning, danger, success, question, example, quote. `[!tip]-` starts folded.
- **Toggle:** `<details><summary>Title</summary>`, a blank line, any blocks, a blank line, `</details>`.
- **Columns:** `<!-- columns 40/60 -->`, blocks, `<!-- column -->`, blocks, `<!-- /columns -->`, each mark on its own line with blank lines around it.
- **Tables:** `| :--- | :---: | ---: |` puts a column left, in the middle or right; `<br>` breaks a line in a cell. The steps `table_cells`, `table_rows` and `table_columns` change a table without sending it again.
- **In a line:** `**bold**`, `==marked==`, `~~struck~~`, `$x^2$`, and `$$` lines around a formula of its own; `[@key, p. 4]` cites a reference.
- **A sub-page** is made with `create_note` and `parent`; write its `[[Title]]` where the reader should find it.
- **Home** is the page with the property `home: true` (`list_notes` marks it). Its parts are embeds by name: `![[#view:Today]]`, also Quick note, Go on with, Needs you, Projects, Pinned, This week, From earlier, At a glance, Favourites, Recent, Next dates, Pages, To-dos, Inbox, Journal, Whiteboards, Decks, Agents today.

Do not write the page's title as a heading: the page shows it already. Go down one heading level at a time.";

/// The recipe, as the server tells it and the skill carries it.
pub const RECIPE: &str = "## Building a dashboard page

Read a page with `read_page_blocks` (its blocks, each with an id and a hash), then change it with `edit_page` steps that name blocks by those ids and hashes. All steps are made together or none is. If a block changed since you read it nothing is written, and you are told what it holds now. The answer lists the changed blocks with their new ids and hashes, so you need not read the page again.

A dashboard shows live views, not copies:

1. Add each view on a line of its own with an `insert` step, or an `embed` step after a block.
2. Put a short summary first: an `insert` step with two or three sentences and links, then a `callout` step around it (kind `tip` or `note`, with a title).
3. Set neighbouring views side by side with a `wrap_columns` step (`blocks`, and a `ratio` such as 40/60). Two or three columns read best.
4. Fold what the reader does not need first, such as long tables or notes, into a `toggle` step with a title.

To show pages you choose as a list, table, gallery or board without a tag, `insert` a bullet list of `[[links]]` between the lines `<!-- view gallery -->` and `<!-- /view -->` (or `list`, `table`, `kanban`). Add or take out a page by its link; keep both comments.

`deck_from_note` turns a finished page into slides. In a chat that previews changes, the page shows as one change for the user to accept or reject.";

#[cfg(test)]
mod tests {
    use std::collections::BTreeSet;

    use kasten_core::pages::STEP_NAMES;

    use super::{MARKDOWN, RECIPE};
    use crate::groups::everything_told;
    use crate::tools::specs;

    /// Words that name fields of a step or its values, not steps or tools.
    const FIELDS: [&str; 9] = [
        "blocks", "ratio", "tip", "note", "title", "list", "table", "kanban", "parent",
    ];

    /// Every backticked word of snake_case in `text` that is neither a step
    /// of `edit_page`, nor a tool of the server, nor a field word.
    fn unknown_names(text: &str) -> BTreeSet<String> {
        let tools: BTreeSet<String> = specs().into_iter().map(|s| s.name).collect();
        text.split('`')
            .skip(1)
            .step_by(2)
            .filter(|word| {
                !word.is_empty() && word.chars().all(|c| c.is_ascii_lowercase() || c == '_')
            })
            .filter(|word| {
                !STEP_NAMES.contains(word) && !tools.contains(*word) && !FIELDS.contains(word)
            })
            .map(str::to_owned)
            .collect()
    }

    #[test]
    fn instructions_recipe_names_only_real_steps_and_tools() {
        assert_eq!(unknown_names(RECIPE), BTreeSet::new());
        assert_eq!(unknown_names(MARKDOWN), BTreeSet::new());
        // The checker does catch a step that is not one.
        let wrong = "Use `wrap_column` and `callout` and `make_columns`.";
        assert_eq!(
            unknown_names(wrong).into_iter().collect::<Vec<_>>(),
            ["make_columns", "wrap_column"]
        );
    }

    #[test]
    fn instructions_recipe_uses_the_steps_a_dashboard_needs() {
        let steps: BTreeSet<&str> = RECIPE
            .split('`')
            .skip(1)
            .step_by(2)
            .filter(|w| STEP_NAMES.contains(w))
            .collect();
        for needed in ["insert", "embed", "callout", "wrap_columns", "toggle"] {
            assert!(steps.contains(needed), "{needed} is not in the recipe");
        }
    }

    #[test]
    fn instructions_recipe_is_short_and_plain() {
        let words = RECIPE.split_whitespace().count();
        assert!(words < 400, "{words} words");
        for jargon in ["commit", "sidecar", "op ", "hash:"] {
            assert!(!RECIPE.contains(jargon), "{jargon}");
        }
    }

    #[test]
    fn instructions_recipe_is_in_what_the_server_tells_agents() {
        let told = everything_told();
        assert!(told.contains(RECIPE) && told.contains(MARKDOWN));
        assert!(told.contains("`read_page_blocks`") && told.contains("`edit_page`"));
        assert!(told.contains("changed since"));
    }

    #[test]
    fn instructions_recipe_is_in_the_skill_with_the_byte_safety_rule() {
        let skill = include_str!("../../../skills/kasten/SKILL.md");
        assert!(skill.contains(RECIPE) && skill.contains(MARKDOWN));
        assert!(skill.contains("`read_page_blocks`") && skill.contains("`edit_page`"));
        assert!(skill.contains("hash"), "the hash rule");
        assert!(skill.contains("changed since"));
    }
}
