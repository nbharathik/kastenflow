//! Widgets: small blocks that the app draws from the lines of a fenced
//! ```` ```widget ```` block (docs/widgets.md). The lines are the truth and
//! nothing in them is code. This module reads them, changes one value without
//! touching another byte, and says what is wrong with what an agent wrote.

mod check;
mod edit;
mod parse;
mod parts;
mod place;
pub mod sums;

pub(crate) use check::brought;
pub use check::check;
pub(crate) use edit::patches;
pub use edit::{Changes, change};
pub use parse::{Level, Part, Problem, Setting, Widget};
pub(crate) use parts::distance;
pub use parts::{Limits, PARTS_JSON, PartInfo, SettingInfo, Shape, Table, info, table};
pub(crate) use place::inside;
pub use place::{PageWidget, fence, is_widget, widgets_of};

/// How to write a widget, for a language model: the lines, the parts and
/// three examples. What the answer should look like is the caller's to say.
pub const HELP: &str = include_str!("help.md");
