//! The whiteboard tools: read_board, create_board,
//! add_to_board, connect and group_on_board, plus list_boards.

use kasten_core::agent::AgentOp;
use kasten_core::board::{self, BoardView};
use kasten_core::{Error, Kasten, Result};
use serde_json::{Value, json};

use super::as_json;
use super::lookup::Lookup;
use super::structure::project_folder;
use crate::board_help::BOARD_HELP;
use crate::params::*;

pub(crate) fn list_boards(k: &Kasten) -> Result<Value> {
    as_json(k.boards()?)
}

pub(crate) fn read_board(k: &Kasten, a: BoardArgs) -> Result<Value> {
    if let Some(help) = board_help(&a) {
        return Ok(help);
    }
    let path = k.resolve_board(&a.board)?;
    board_as(a.kind.as_deref(), &k.board(&path)?)
}

/// The guide to laying out a board, when `kind` asks for it (no board is read).
pub(crate) fn board_help(a: &BoardArgs) -> Option<Value> {
    (a.kind.as_deref().map(str::trim) == Some("help")).then(|| json!({ "help": BOARD_HELP }))
}

/// A board as `kind` asks to read it: its nodes (the default), an outline, a
/// lint report or a draft picture.
pub(crate) fn board_as(kind: Option<&str>, view: &BoardView) -> Result<Value> {
    match kind
        .map(str::trim)
        .filter(|k| !k.is_empty())
        .unwrap_or("nodes")
    {
        "nodes" => board_json(view),
        "outline" => Ok(json!({
            "path": view.path,
            "outline": board::outline(view),
        })),
        "lint" => as_json(board::lint(view)),
        "preview" => Ok(json!({
            "path": view.path,
            "format": "svg",
            "svg": board::picture(view),
            "note": "A draft: boxes and words cut at the box edge, straight arrows. Use lint for what to fix.",
        })),
        other => Err(Error::Invalid(format!(
            "kind is nodes, outline, lint, preview or help, not “{other}”"
        ))),
    }
}

/// A board as an agent reads it. A drawing's line is thousands of numbers
/// that tell an agent nothing: it gets how many there are.
pub(crate) fn board_json(view: &BoardView) -> Result<Value> {
    let mut board = as_json(view)?;
    if let Some(nodes) = board.get_mut("nodes").and_then(Value::as_array_mut) {
        for draw in nodes.iter_mut().filter_map(|n| n.get_mut("draw")) {
            let count = draw["points"]
                .as_str()
                .map_or(0, |p| p.split_whitespace().count());
            draw["points"] = count.into();
        }
    }
    Ok(board)
}

pub(crate) fn create_board(k: &dyn Lookup, a: CreateBoardArgs) -> Result<AgentOp> {
    Ok(AgentOp::CreateBoard {
        title: a.title,
        project: project_folder(k, a.project)?,
    })
}

pub(crate) fn add_to_board(k: &dyn Lookup, a: AddToBoardArgs) -> Result<AgentOp> {
    let board = k.resolve_board(&a.board)?;
    let notes = a
        .notes
        .iter()
        .map(|n| k.resolve(n))
        .collect::<Result<Vec<_>>>()?;
    Ok(AgentOp::AddToBoard {
        board,
        notes,
        layout: a.layout,
        positions: a.positions,
    })
}

pub(crate) fn connect(k: &dyn Lookup, a: ConnectArgs) -> Result<AgentOp> {
    Ok(AgentOp::Connect {
        board: k.resolve_board(&a.board)?,
        from: a.from,
        to: a.to,
        label: a.label,
    })
}

pub(crate) fn group_on_board(k: &dyn Lookup, a: GroupArgs) -> Result<AgentOp> {
    Ok(AgentOp::Group {
        board: k.resolve_board(&a.board)?,
        nodes: a.nodes,
        label: a.title,
    })
}
