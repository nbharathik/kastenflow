//! A talk that is written, not drawn: a page of the host whose sections are its slides. A heading of the second
//! level starts a slide, one of the first level a part of the talk, and the page's title is the first slide. Short
//! lines, lists, tables, pictures, code, formulas and quotes go on the slide; longer sentences are what the speaker
//! says, and become the notes.
//!
//! The rule is the same everywhere and lives here: [`plan`] reads the page into [`TalkSlide`]s, [`Maker`] makes a
//! real slide of each, and what a person chose otherwise stands in the page in comments ([`choices`]), so the page
//! stays plain Markdown. Nothing here reads a file: the host hands over the page.

mod choices;
mod make;
mod pictures;
mod plan;
mod read;
mod remake;
#[cfg(test)]
mod tests;
mod update;

pub use make::{Maker, TalkLook, TalkPage, made_of};
pub use plan::{SlideKind, TalkSlide, plan};
pub use read::is_spoken;
pub(crate) use remake::remade;
pub use update::{TalkChange, TalkState, changes, standing};
pub(crate) use update::{differences, heading_of, maker_for, matched, page_of};

/// The key of a page's frontmatter that names the theme of its slides.
pub const THEME_KEY: &str = "slides-theme";
