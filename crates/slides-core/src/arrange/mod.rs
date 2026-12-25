//! How a slide's own words and pictures want to stand: which layout some content calls for, and the
//! other looks a slide that is there could have. Everything is read from the shape of the content (a
//! list, dates, a figure, one picture); nothing is asked of a model, and the same slide always gives
//! the same answer.

mod few;
mod held;
mod looks;
mod pick;
mod words;

pub use few::{Before, few_points, over, spread, statement};
pub(crate) use held::is_empty_slot;
pub use looks::{Idea, Look, arrange, ideas, ideas_of};
pub use pick::{Pick, Piece, as_lead, halves, pick, pick_after};
pub use words::{
    are_dates, are_explained, are_short, entries, figure, figure_title, is_figure, quotation,
    repeats,
};
