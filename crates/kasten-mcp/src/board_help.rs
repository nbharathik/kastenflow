//! What `read_board` answers to `kind: "help"`: how to lay out a whiteboard,
//! in few words. It is read when a board is about to be built, not on every
//! connection, so the instructions stay small.

pub(crate) const BOARD_HELP: &str = "\
HOW TO BUILD A WHITEBOARD
Order of work: create_board (or read_board), one board_edit call with all the steps, read_board with kind `lint`, fix what it lists in a second board_edit call, then kind `preview` or `outline` to look. A call is all or nothing and one undo takes it back.

Naming. A step names a node by its id or by its words: a card's note title, a section's label, a sticky's or shape's text (exact, ignoring case). Words must belong to one node; give short unique words to what you make, so later steps can name it. add_sticky, add_shape and add_section may leave x and y out (0), then `arrange`.

Steps, in a sensible order:
1. Make nodes: add_sticky (260 by 120), add_shape (shape, text, width, height), add_link, add_section. Notes go on with add_to_board.
2. `connect` {from, to, label}: one arrow per relation, a short verb as label.
3. `arrange` {mode, ids?}: `tree` follows the arrows (direction down or right; use it for flows, org charts, mind maps), `grid` fills rows, `columns` fills each column down (use it for kanban: lay out each column's nodes first with its own ids, then align). ids left out means everything but sections and locked nodes. Do this before grouping.
4. `fit` makes stickies tall enough for their words; or `resize` {id, width, height} (x and y may stay out). `align` {ids, how: left, centre, right, top, middle, bottom} and `distribute` {ids, axis} (three or more) tidy by hand. Size nodes before grouping them: a node that grows after its section was made crosses the section's edge.
5. `group` {ids, label}: wraps nodes in a section with room for its label. Group last, after arranging and fitting; do not move or resize a node across a section's edge afterwards.
6. `restyle` {ids, color}: 1 red, 2 orange, 3 yellow, 4 green, 5 cyan, 6 purple, or #rrggbb. Use colour to mean something (status, owner), at most four colours, and say what each means in a sticky.
7. `lock` {ids, locked: true} on what the person wants kept as it is: later steps leave it alone. Only the person can unlock a node, from its menu on the board; ask them if a locked one has to change.

Rules of layout. Keep 40 px between nodes and 80 px between rows of a tree. Read order is top to bottom, left to right: put the start top-left. One idea per sticky, under 25 words. Under 40 nodes on a board; split a bigger subject into sections or a second board. Prefer arrows between cards and stickies, not sections. Label an arrow when the relation is not obvious.

Lint kinds. overlap: move or arrange. straddle: a node crosses a section's edge; move it in or out. empty_section: delete the section or fill it. cut_off: fit. missing_file: the card's note is gone. spec: something other JSON Canvas readers (Obsidian) may not show; fix errors first.

The board file is JSON Canvas, so Obsidian opens it as it is. Shapes, pen strokes, folded sections and locks are KastenFlow's own and other readers skip them. Taking many nodes off at once waits for the person.";

#[cfg(test)]
mod tests {
    use super::BOARD_HELP;

    #[test]
    fn the_guide_is_short_and_names_every_new_step() {
        assert!(BOARD_HELP.len() < 4_500, "{} bytes", BOARD_HELP.len());
        for step in [
            "connect",
            "arrange",
            "group",
            "fit",
            "resize",
            "align",
            "distribute",
            "restyle",
            "lock",
        ] {
            assert!(BOARD_HELP.contains(step), "{step}");
        }
    }

    #[test]
    fn nodes_are_sized_before_they_are_grouped_and_the_words_read_cleanly() {
        let fit = BOARD_HELP.find("`fit` makes").unwrap();
        let group = BOARD_HELP.find("`group` {ids").unwrap();
        assert!(fit < group, "fit comes before group");
        assert!(!BOARD_HELP.contains("sections.Label"));
    }
}
