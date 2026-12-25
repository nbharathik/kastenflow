//! What a gallery shows of the built-in themes: which belong together, what each is for, and which
//! are kept from earlier versions.

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use ts_rs::TS;

model! {
    /// One built-in theme as a gallery lists it.
    #[serde(rename_all = "camelCase")]
    pub struct ThemeCard {
        /// The name a deck is made with.
        pub name: String,
        /// The design it is a version of: a light theme and its dark one share it.
        pub design: String,
        /// Whether it is the version for a dark room.
        pub dark: bool,
        /// Whether it is kept from an earlier version, as it was.
        pub earlier: bool,
        /// What it is for, in a few words.
        pub about: String,
    }
}

/// Each design: its name, its dark version, and what it is for.
const DESIGNS: [(&str, Option<&str>, &str); 9] = [
    ("Light", Some("Dark"), "Plain and clear, for any talk"),
    (
        "Classic",
        Some("Classic Dark"),
        "Dark blue titles over a thin line, for work",
    ),
    (
        "Warm Paper",
        Some("Warm Paper Dark"),
        "Headings like a book, for a story or a review",
    ),
    (
        "Academic",
        Some("Academic Dark"),
        "Section, talk and page named, for a thesis or a conference",
    ),
    (
        "Lecture",
        Some("Lecture Dark"),
        "A logo and a margin for notes, for teaching",
    ),
    (
        "Modern",
        Some("Modern Dark"),
        "The title at the side, the matter beside it",
    ),
    (
        "Minimal",
        Some("Minimal Dark"),
        "Wide margins and light type, for few words",
    ),
    ("Bold", Some("Bold Dark"), "Very large type, for a stage"),
    ("Report", None, "Smaller type, for reading on paper"),
];

const EARLIER: [(&str, bool, &str); 3] = [
    ("Serif", false, "Warm white and serif headings"),
    ("Pitch", true, "Midnight blue with an amber stripe"),
    ("Dark Studio", true, "Near-black with cyan corners"),
];

/// The built-in themes in the order a gallery shows them.
pub fn cards() -> Vec<ThemeCard> {
    let card = |name: &str, design: &str, dark: bool, earlier: bool, about: &str| ThemeCard {
        name: name.to_owned(),
        design: design.to_owned(),
        dark,
        earlier,
        about: about.to_owned(),
    };
    let designs = DESIGNS.iter().flat_map(|(name, dark, about)| {
        let light = card(name, name, false, false, about);
        let dark = dark.map(|dark| card(dark, name, true, false, about));
        std::iter::once(light).chain(dark)
    });
    let earlier = EARLIER
        .iter()
        .map(|(name, dark, about)| card(name, name, *dark, true, about));
    designs.chain(earlier).collect()
}
