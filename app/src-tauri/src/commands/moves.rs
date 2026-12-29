//! Tauri commands for text that moves between pages: blocks to another page,
//! and pages made one. Each maps to one kasten-core op, one change that one
//! Undo takes back.

use kasten_core::{Instant, Merged, MoveTo, MoveWhat, MovedBlocks};
use serde::Deserialize;
use tauri::State;

use super::notes::{HUMAN, OpenVault};

/// Lines of the page's body, from 0, both included.
#[derive(Debug, Clone, Copy, Deserialize)]
pub struct BlockLines {
    from: usize,
    to: usize,
}

/// Moves the blocks on `lines` to a new page or to the end of another.
/// `base` is the page's hash when the lines were counted.
#[tauri::command(async)]
pub fn move_blocks(
    state: State<'_, OpenVault>,
    path: String,
    base: String,
    lines: BlockLines,
    to: MoveTo,
) -> Result<MovedBlocks, String> {
    let what = MoveWhat::Lines {
        from: lines.from,
        to: lines.to,
    };
    state.run(|k| k.move_blocks(&HUMAN, &path, Some(&base), &what, &to, Instant::now()))
}

/// Puts the text of the pages at `from` at the end of `into`; those pages go
/// to the trash.
#[tauri::command(async)]
pub fn merge_notes(
    state: State<'_, OpenVault>,
    into: String,
    from: Vec<String>,
) -> Result<Merged, String> {
    state.run(|k| k.merge_notes(&HUMAN, &into, &from, Instant::now()))
}
