//! The example slides a template brings: a short real talk, the history of the bicycle, with every
//! kind of slide a talk needs. The same talk in every theme, so themes can be compared slide for
//! slide. They are ordinary slides the person keeps, changes or deletes, and the notes of each say
//! in a line how such a slide is best used.

use crate::parts::PartKind;

/// Something on an example slide that is not words in a slot.
pub enum Thing {
    None,
    /// A table in the layout's table slot: its rows, the header first.
    Table(&'static [&'static [&'static str]]),
    /// Columns in the layout's chart slot: the names and the number of each, and how numbers are written.
    Chart(&'static [(&'static str, f64)], &'static str),
    /// A ready-made part under the title: the name and the words of each entry.
    Part(PartKind, &'static [(&'static str, &'static str)]),
}

/// One example slide.
pub struct Example {
    pub layout: &'static str,
    /// The layout to use in a theme that lacks `layout`: one of the twelve every theme has had.
    pub or: &'static str,
    /// The Markdown of each slot, by role.
    pub content: &'static [(&'static str, &'static str)],
    pub thing: Thing,
    /// The speaker notes: one line of advice.
    pub notes: &'static str,
}

/// Stands for the deck's title in the first slide's words.
pub const TITLE: &str = "{title}";

const fn words(
    layout: &'static str,
    or: &'static str,
    content: &'static [(&'static str, &'static str)],
    notes: &'static str,
) -> Example {
    Example {
        layout,
        or,
        content,
        thing: Thing::None,
        notes,
    }
}

/// The example slides, in the order a deck starts with them.
pub const EXAMPLES: [Example; 13] = [
    words(
        "title",
        "title",
        &[
            ("title", TITLE),
            ("subtitle", "Your name, the place and the date"),
        ],
        "These example slides are a short talk that shows the template at work. Keep the layouts you need, write over the words, and delete the rest.",
    ),
    words(
        "agenda",
        "title-body",
        &[
            ("title", "How the bicycle found its shape"),
            (
                "body",
                "1. Before the pedal\n2. The high wheel\n3. The safety bicycle\n4. Why it lasted",
            ),
        ],
        "Three to five parts are enough. Say why the order is what it is, then move on: nobody came for the agenda.",
    ),
    words(
        "section",
        "section",
        &[
            ("title", "Before the pedal"),
            ("subtitle", "1817 to the 1860s"),
        ],
        "A section slide is a pause. Say in one sentence what the next part answers.",
    ),
    words(
        "title-image",
        "title-image",
        &[
            ("title", "The first one had no pedals"),
            (
                "body",
                "- Karl Drais rode it in Mannheim in 1817\n- The rider pushed off with both feet\n- He called it a running machine",
            ),
        ],
        "Drop a picture on the empty half. One large picture says more than three small ones.",
    ),
    words(
        "title-body",
        "title-body",
        &[
            ("title", "A larger wheel went further"),
            (
                "body",
                "- Pedals turned the front wheel directly\n- One turn of the pedals was one turn of the wheel\n- So the wheel grew as large as the rider's legs allowed",
            ),
        ],
        "Let the title say the point and the list say why. Three short points read best; keep the rest for your voice.",
    ),
    words(
        "comparison",
        "comparison",
        &[
            ("title", "A chain made the bicycle safe"),
            ("label", "High wheeler"),
            (
                "body",
                "- The rider sat above the front wheel\n- A stone could throw the rider over it\n- Fast, and hard to climb onto",
            ),
            ("label2", "Safety bicycle"),
            (
                "body2",
                "- The rider sat between the wheels\n- Both feet could reach the ground\n- Gears did what the large wheel had done",
            ),
        ],
        "Compare the same things on both sides, in the same order, and let the title say which wins.",
    ),
    words(
        "big-number",
        "big-number",
        &[
            ("number", "1885"),
            (
                "label",
                "The Rover goes on sale: a chain to the rear wheel, and two wheels of nearly the same size",
            ),
        ],
        "One number that matters, and one line that says what it is. Say it aloud, then wait.",
    ),
    Example {
        layout: "table",
        or: "title-only",
        content: &[
            ("title", "Four machines in about seventy years"),
            (
                "caption",
                "Source: David V. Herlihy, Bicycle: The History, 2004",
            ),
        ],
        thing: Thing::Table(&[
            &["Machine", "From", "What drives it"],
            &["Running machine", "1817", "Feet on the ground"],
            &["Velocipede", "1860s", "Pedals on the front wheel"],
            &[
                "High wheeler",
                "1870s",
                "Pedals on a much larger front wheel",
            ],
            &["Safety bicycle", "1885", "A chain to the rear wheel"],
        ]),
        notes: "A table is for looking something up. Point at the one row that matters.",
    },
    Example {
        layout: "title-only",
        or: "title-only",
        content: &[("title", "Each idea solved the last problem")],
        thing: Thing::Part(
            PartKind::Timeline,
            &[
                ("1817", "Two wheels in a line, steered by the front one"),
                ("1860s", "Pedals, so the feet leave the ground"),
                ("1870s", "A high front wheel, for more speed"),
                ("1885", "A chain, so the wheels can be small again"),
                ("1888", "Dunlop's air-filled tyre, for a softer ride"),
            ],
        ),
        notes: "Tell it as a story: each date is the answer to the one before. Leave out dates you will not speak about.",
    },
    Example {
        layout: "chart",
        or: "title-only",
        content: &[
            ("title", "Cycling needs a fifth of the energy"),
            (
                "caption",
                "Calories per gram and kilometre. S. S. Wilson, Scientific American, March 1973",
            ),
        ],
        thing: Thing::Chart(&[("Walking", 0.75), ("Cycling", 0.15)], "0.00"),
        notes: "Write what the chart shows in the title, so the picture only has to prove it. Always say where the numbers are from.",
    },
    words(
        "quote",
        "quote",
        &[
            (
                "quote",
                "I think it has done more to emancipate women than anything else in the world.",
            ),
            (
                "caption",
                "Susan B. Anthony on the bicycle, New York World, 1896",
            ),
        ],
        "Read a quotation slowly, word for word, and say who it is from before you go on.",
    ),
    words(
        "references",
        "title-body",
        &[
            ("title", "References"),
            (
                "body",
                "- Hadland, T. and Lessing, H.-E. *Bicycle Design: An Illustrated History*. MIT Press, 2014.\n- Herlihy, D. V. *Bicycle: The History*. Yale University Press, 2004.\n- Wilson, S. S. Bicycle Technology. *Scientific American*, March 1973.",
            ),
        ],
        "Nobody reads this aloud. It is here for the person who asks afterwards.",
    ),
    words(
        "thanks",
        "title",
        &[
            ("title", "Thank you"),
            ("subtitle", "Questions and comments are welcome"),
        ],
        "Leave this slide on while you answer questions, or go back to the one slide people should remember.",
    ),
];
