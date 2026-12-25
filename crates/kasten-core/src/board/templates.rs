//! Board templates: boards whose layout is the point, to start another from.
//! Five come with the app. A person's own are plain `.canvas` files in
//! `templates/boards/` of the vault, where they can be seen, opened, copied to
//! another vault and trashed. They are not listed with the person's boards,
//! and only a person writes one, as all of `templates/`.

use super::files::{board_file, board_text, checked_title, plan_board};
use super::{BoardView, Canvas};
use crate::atomic::create_atomic;
use crate::error::{Error, Result};
use crate::ops::free_file;
use crate::slug::slugify;
use crate::vault::{Vault, in_templates};

/// Where a person's own templates are kept.
pub const TEMPLATE_FOLDER: &str = "templates/boards";

/// The templates that come with the app: the name a caller gives, and the board.
const SHIPPED: [(&str, &str); 5] = [
    (
        "sections",
        include_str!("../../defaults/boards/sections.canvas"),
    ),
    (
        "weekly-plan",
        include_str!("../../defaults/boards/weekly-plan.canvas"),
    ),
    (
        "timeline",
        include_str!("../../defaults/boards/timeline.canvas"),
    ),
    (
        "retrospective",
        include_str!("../../defaults/boards/retrospective.canvas"),
    ),
    ("swot", include_str!("../../defaults/boards/swot.canvas")),
];

/// A template to choose, with its board for the small picture.
#[derive(Debug, Clone, PartialEq, serde::Serialize)]
pub struct BoardTemplate {
    /// What `create_board_from` takes: a name, or the path of a person's own.
    pub id: String,
    pub title: String,
    /// The person's own, a file in the vault.
    pub own: bool,
    pub board: BoardView,
}

/// Whether `path` is a board in the vault's `templates/` folder.
pub fn is_template(path: &str) -> bool {
    path.ends_with(".canvas") && in_templates(path)
}

/// Every template: those of the app first, then the person's own by title.
/// One that cannot be read is left out.
pub fn templates(vault: &Vault) -> Result<Vec<BoardTemplate>> {
    let mut out = Vec::new();
    for (id, text) in SHIPPED {
        let board = BoardView::of(vault, id, &Canvas::parse(text)?);
        out.push(BoardTemplate {
            id: id.to_owned(),
            title: board.title.clone(),
            own: false,
            board,
        });
    }
    let mut own: Vec<BoardTemplate> = vault
        .files(".canvas")?
        .into_iter()
        .filter(|file| is_template(&file.path))
        .filter_map(|file| {
            let canvas = Canvas::parse(&board_text(vault, &file.path).ok()?).ok()?;
            let board = BoardView::of(vault, &file.path, &canvas);
            Some(BoardTemplate {
                id: file.path,
                title: board.title.clone(),
                own: true,
                board,
            })
        })
        .collect();
    own.sort_by_key(|t| t.title.to_lowercase());
    out.extend(own);
    Ok(out)
}

fn template(vault: &Vault, id: &str) -> Result<Canvas> {
    if let Some((_, text)) = SHIPPED.iter().find(|(name, _)| *name == id) {
        return Canvas::parse(text);
    }
    if !is_template(id) {
        return Err(Error::Invalid(format!("No board template {id}")));
    }
    Canvas::parse(&board_text(vault, id)?)
}

/// `create_board`, holding what the template `id` holds; returns its path.
pub fn create_board_from(
    vault: &Vault,
    title: &str,
    project: Option<&str>,
    id: &str,
) -> Result<String> {
    let mut canvas = template(vault, id)?;
    let (path, _) = plan_board(vault, title, project, &std::collections::HashSet::new())?;
    canvas.set_title(checked_title(title)?)?;
    create_atomic(&board_file(vault, &path)?, canvas.to_text().as_bytes())?;
    Ok(path)
}

/// Keeps the board at `path`, as it is, as a template called `title`; returns
/// the template's path. No file is ever replaced.
pub fn save_template(vault: &Vault, path: &str, title: &str) -> Result<String> {
    let title = checked_title(title)?;
    let mut canvas = Canvas::parse(&board_text(vault, path)?)?;
    canvas.set_title(title)?;
    // A template of a page's mind map follows no page.
    canvas.set_source(None)?;
    let target = free_file(vault, TEMPLATE_FOLDER, &slugify(title), ".canvas");
    create_atomic(&board_file(vault, &target)?, canvas.to_text().as_bytes())?;
    Ok(target)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_shipped_templates_are_boards_in_house_style() {
        for (id, text) in SHIPPED {
            let canvas = Canvas::parse(text).unwrap();
            assert_eq!(canvas.to_text(), text, "{id}");
            assert!(canvas.title().is_some(), "{id}");
        }
    }
}
