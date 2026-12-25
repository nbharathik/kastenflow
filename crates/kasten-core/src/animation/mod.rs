//! The file of an animation, `assets/<name>.animation.svg`: an ordinary SVG
//! that shows a still picture, with a small program in its `<metadata>`.
//! Every program that shows SVG shows the picture, and nothing in it runs;
//! KastenFlow runs the program in a sealed frame in the picture's place. The
//! code, the settings and the words of the inputs stand in the file byte for
//! byte. The app's own code reads and writes the same form
//! (`packages/animation/src/file`), and both are held to the examples in
//! `fixtures/animations/`.

mod edit;
mod format;
mod same;
mod settings;

pub use edit::{AnimationEdit, NewAnimation, edit, undrawn_still, write};
pub use format::{Animation, drawn_from, read};
pub use same::{code_hash, only_drawn, version};
pub use settings::{Input, Step};

/// What the file of an animation ends with.
pub const EXT: &str = ".animation.svg";

/// The largest of each part, in the units a script counts text in.
pub mod limits {
    pub const CODE: usize = 200_000;
    pub const SETTINGS: usize = 1_000_000;
    pub const STILL: usize = 4_000_000;
    pub const FILE: usize = 5_000_000;
    pub const INPUTS: usize = 30;
    /// The width and height a picture may have.
    pub const SIDE: std::ops::RangeInclusive<f64> = 100.0..=4096.0;
}

/// Whether a path is that of an animation.
pub fn is_path(path: &str) -> bool {
    path.to_ascii_lowercase().ends_with(EXT)
}

/// The Markdown that shows the animation at `path` on `page`, by a link from
/// that page's folder; without a page, one that starts at the vault and holds
/// on every page.
pub fn markdown_for(page: Option<&str>, title: &str, path: &str) -> String {
    let link = match page {
        Some(page) => format!("{}{path}", "../".repeat(page.matches('/').count())),
        None => format!("/{path}"),
    };
    format!("![{}]({link})", title.replace(['[', ']', '\\'], ""))
}

/// An animation as a list shows it, read from its file without running it.
#[derive(Debug, Clone, PartialEq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AnimationInfo {
    pub path: String,
    pub title: String,
    pub description: Option<String>,
    pub width: u32,
    pub height: u32,
    /// The steps as they were when the program last ran.
    pub steps: Vec<Step>,
    pub inputs: Vec<Input>,
    /// Whether the still shows what the program draws now.
    pub drawn: bool,
}

/// An animation opened to look at or to change, with the hash a change brings back.
#[derive(Debug, Clone, PartialEq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AnimationDoc {
    pub path: String,
    pub hash: String,
    /// The whole file.
    pub text: String,
    /// The hash of the code alone, which a person's "may run" is kept by.
    pub code_hash: String,
}
