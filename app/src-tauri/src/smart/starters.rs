//! The starter smart pages the app ships: the files of each (a manifest, the
//! page's layout, its script) and the text the page starts with. They are the
//! app's own copy of `src/smart-kit/starters/`, compiled in, so a new page is
//! made from them by the core (`Kasten::smart_new_page`) and the window never
//! sends file contents. A person's own templates (`templates/smart/<slug>/`)
//! are listed beside them under the id `mine:<slug>`.

/// One starter.
pub struct Starter {
    pub id: &'static str,
    pub name: &'static str,
    pub summary: &'static str,
    /// The name of one of the app's icons (`app/src/ui/icons.ts`).
    pub icon: &'static str,
    /// What it is best as: a `block` in a page, or a `page` of its own. It works as both.
    pub kind: &'static str,
    /// Where the gallery lists it: Track, Plan or Show.
    pub group: &'static str,
    /// The page's text.
    pub body: &'static str,
    /// The folder's files, by path.
    pub files: &'static [(&'static str, &'static str)],
}

macro_rules! file {
    ($slug:literal, $name:literal) => {
        (
            $name,
            include_str!(concat!(
                "../../../src/smart-kit/starters/",
                $slug,
                "/",
                $name
            )),
        )
    };
}

macro_rules! starter {
    ($slug:literal, $name:literal, $summary:literal, $icon:literal, $kind:literal, $group:literal) => {
        Starter {
            id: $slug,
            name: $name,
            summary: $summary,
            icon: $icon,
            kind: $kind,
            group: $group,
            body: include_str!(concat!(
                "../../../src/smart-kit/starters/",
                $slug,
                "/page.md"
            )),
            files: &[
                file!($slug, "smart.yaml"),
                file!($slug, "index.html"),
                file!($slug, "app.js"),
            ],
        }
    };
}

/// The id a person's own template has in the list: `mine:<slug>`.
pub const MINE: &str = "mine:";

/// Every starter, in the order they are offered.
pub const STARTERS: &[Starter] = &[
    starter!(
        "dashboard",
        "Dashboard",
        "Counts, a chart and a table of the notes you tag",
        "dashboard",
        "page",
        "Show"
    ),
    starter!(
        "tracker",
        "Tracker",
        "Deadlines on a timeline, with countdowns and their status",
        "calendar-check",
        "page",
        "Track"
    ),
    starter!(
        "gallery",
        "Gallery",
        "Pictures from your notes in a grid",
        "gallery",
        "page",
        "Show"
    ),
    starter!(
        "map",
        "Map",
        "Notes with a place, pinned on a world map",
        "map",
        "page",
        "Show"
    ),
    starter!(
        "timeline",
        "Timeline",
        "Notes with dates, laid out in time",
        "timeline",
        "block",
        "Plan"
    ),
    starter!(
        "habits",
        "Habit tracker",
        "A row for each habit, a box for each day",
        "check",
        "block",
        "Track"
    ),
    starter!(
        "countdown",
        "Countdown",
        "How many days are left until the next big day",
        "clock",
        "block",
        "Plan"
    ),
    starter!(
        "reading",
        "Reading list",
        "Books you read, want to read and have read",
        "book",
        "page",
        "Track"
    ),
    starter!(
        "board",
        "Status board",
        "Cards in columns, moved by dragging them",
        "kanban",
        "page",
        "Plan"
    ),
    starter!(
        "calendar",
        "Calendar",
        "A month with the notes that have a date",
        "calendar",
        "page",
        "Plan"
    ),
    starter!(
        "progress",
        "Goal progress",
        "A bar for each goal, with a button to add to it",
        "gauge",
        "block",
        "Track"
    ),
    starter!(
        "focus",
        "Focus timer",
        "Rounds of work and rest, kept in the note you work on",
        "circle-dot",
        "block",
        "Track"
    ),
    starter!(
        "week",
        "This week",
        "Seven days with your events and to-dos",
        "calendar-days",
        "block",
        "Plan"
    ),
];

/// The starter with this id.
pub fn find(id: &str) -> Option<&'static Starter> {
    STARTERS.iter().find(|s| s.id == id)
}
