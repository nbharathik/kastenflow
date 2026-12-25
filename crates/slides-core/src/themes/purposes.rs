//! What a new deck can be for: a weekly update, a lecture, a talk on a paper. Each purpose is six to
//! eight slides on the layouts of whatever theme the deck has, a person's own template among them. The
//! slides are empty: every slot carries a hint, which only an editor shows, so nothing a person did not
//! write can reach an audience.

use std::cmp::Reverse;
use std::collections::HashSet;

use crate::ids::{ELEMENT, IdGen, SLIDE};
use crate::model::{Element, Layout, Slide, Text, Theme};
use crate::ops::{CHART_ROLE, TABLE_ROLE, placeholder_element};

/// One slide of a purpose: the layout it is best on, the one to use in a theme that lacks it, and what
/// each slot asks for, by role.
struct Step {
    layout: &'static str,
    or: &'static str,
    hints: &'static [(&'static str, &'static str)],
}

/// What a talk is for, and the slides it starts with.
pub struct Purpose {
    pub name: &'static str,
    /// What a person reads.
    pub label: &'static str,
    steps: &'static [Step],
}

const fn on(
    layout: &'static str,
    or: &'static str,
    hints: &'static [(&'static str, &'static str)],
) -> Step {
    Step { layout, or, hints }
}

/// The purposes, in the order they are offered.
pub const PURPOSES: [Purpose; 6] = [
    Purpose {
        name: "weekly-update",
        label: "Weekly update",
        steps: &[
            on(
                "title",
                "section",
                &[
                    ("title", "The team or the project"),
                    ("subtitle", "Your name and the week"),
                ],
            ),
            on(
                "title-body",
                "agenda",
                &[
                    ("title", "The week in one sentence"),
                    ("body", "Three things to know, the most important first"),
                ],
            ),
            on(
                "comparison",
                "two-columns",
                &[
                    ("title", "What changed since last week"),
                    ("label", "Finished"),
                    ("body", "What is done, and what it means"),
                    ("label2", "Still open"),
                    ("body2", "What is not done, and why"),
                ],
            ),
            on(
                "big-number",
                "title-body",
                &[
                    ("number", "Figure"),
                    ("label", "What it counts, and how it moved this week"),
                ],
            ),
            on(
                "title-image",
                "image-left",
                &[
                    ("title", "What there is to show"),
                    ("body", "What to look at"),
                    ("image", "A picture or a chart of the work"),
                ],
            ),
            on(
                "two-columns",
                "comparison",
                &[
                    ("title", "What is in the way"),
                    ("body", "Problems and risks"),
                    ("body2", "What would help, and from whom"),
                ],
            ),
            on(
                "title-body",
                "agenda",
                &[
                    ("title", "What comes next week"),
                    ("body", "Who does what, and by when"),
                ],
            ),
        ],
    },
    Purpose {
        name: "lecture",
        label: "Lecture",
        steps: &[
            on(
                "title",
                "section",
                &[
                    ("title", "Title of the lecture"),
                    ("subtitle", "The course, your name and the date"),
                ],
            ),
            on(
                "agenda",
                "title-body",
                &[
                    ("title", "What today is about"),
                    ("body", "The parts of the lecture, one on each line"),
                ],
            ),
            on(
                "title-body",
                "agenda",
                &[
                    ("title", "What to remember from last time"),
                    ("body", "Two or three things today builds on"),
                ],
            ),
            on(
                "section",
                "title",
                &[
                    ("title", "Name of the first part"),
                    ("subtitle", "The question it answers"),
                ],
            ),
            on(
                "title-body",
                "agenda",
                &[
                    ("title", "The main idea in one sentence"),
                    ("body", "What it says, and why it matters"),
                ],
            ),
            on(
                "title-image",
                "image-left",
                &[
                    ("title", "An example"),
                    ("body", "What to see in the picture"),
                    ("image", "A picture, a diagram or a chart"),
                ],
            ),
            on(
                "title-body",
                "agenda",
                &[
                    ("title", "A question for the room"),
                    ("body", "Something to work out in two minutes"),
                ],
            ),
            on(
                "title-body",
                "agenda",
                &[
                    ("title", "What to take home"),
                    ("body", "Three points, and what to read before next time"),
                ],
            ),
        ],
    },
    Purpose {
        name: "paper-talk",
        label: "Paper talk",
        steps: &[
            on(
                "title",
                "section",
                &[
                    ("title", "Title of the paper"),
                    ("subtitle", "The authors, where it appeared and the year"),
                ],
            ),
            on(
                "title-body",
                "agenda",
                &[
                    ("title", "The problem in one sentence"),
                    ("body", "Who has it, and why it was still open"),
                ],
            ),
            on(
                "two-columns",
                "comparison",
                &[
                    ("title", "What was known before"),
                    ("body", "What earlier work does"),
                    ("body2", "What it leaves open"),
                ],
            ),
            on(
                "title-image",
                "image-left",
                &[
                    ("title", "The main idea"),
                    ("body", "How it works, in three steps"),
                    ("image", "The figure that explains it"),
                ],
            ),
            on(
                "title-body",
                "agenda",
                &[
                    ("title", "How it was tested"),
                    ("body", "The data, the measure and what it is compared with"),
                ],
            ),
            on(
                "image-caption",
                "title-image",
                &[
                    ("image", "The result that matters most, as a chart"),
                    ("caption", "What the chart shows, and where it is from"),
                ],
            ),
            on(
                "comparison",
                "two-columns",
                &[
                    ("title", "What to make of it"),
                    ("label", "Strengths"),
                    ("body", "What convinces"),
                    ("label2", "Limits"),
                    ("body2", "What it does not show"),
                ],
            ),
            on(
                "references",
                "title-body",
                &[
                    ("title", "References"),
                    ("body", "The works you name, one on each line"),
                ],
            ),
        ],
    },
    Purpose {
        name: "project-review",
        label: "Project review",
        steps: &[
            on(
                "title",
                "section",
                &[
                    ("title", "Name of the project"),
                    ("subtitle", "Your name and the date of the review"),
                ],
            ),
            on(
                "title-body",
                "agenda",
                &[
                    ("title", "Where the project stands"),
                    ("body", "The goal, the state, and what you need today"),
                ],
            ),
            on(
                "comparison",
                "two-columns",
                &[
                    ("title", "What was planned, and what happened"),
                    ("label", "Planned"),
                    ("body", "What was promised, and by when"),
                    ("label2", "Done"),
                    ("body2", "What was delivered, and when"),
                ],
            ),
            on(
                "big-number",
                "title-body",
                &[
                    ("number", "Figure"),
                    ("label", "The result that says most about the project"),
                ],
            ),
            on(
                "title-image",
                "image-left",
                &[
                    ("title", "What it looks like now"),
                    ("body", "What to notice"),
                    ("image", "A picture, a screenshot or a chart"),
                ],
            ),
            on(
                "two-columns",
                "comparison",
                &[
                    ("title", "What was learned"),
                    ("body", "What went well"),
                    ("body2", "What to do differently"),
                ],
            ),
            on(
                "title-body",
                "agenda",
                &[
                    ("title", "What to decide today"),
                    ("body", "Each decision, who makes it, and what follows"),
                ],
            ),
        ],
    },
    Purpose {
        name: "pitch",
        label: "Pitch",
        steps: &[
            on(
                "title",
                "section",
                &[
                    ("title", "Name of the idea"),
                    ("subtitle", "What it does, in one line"),
                ],
            ),
            on(
                "title-body",
                "agenda",
                &[
                    ("title", "The problem"),
                    ("body", "Who has it, and what it costs them"),
                ],
            ),
            on(
                "title-image",
                "image-left",
                &[
                    ("title", "The solution"),
                    ("body", "What changes for them"),
                    ("image", "A picture of it in use"),
                ],
            ),
            on(
                "big-number",
                "title-body",
                &[
                    ("number", "Figure"),
                    ("label", "How many have the problem, and who counted"),
                ],
            ),
            on(
                "two-columns",
                "comparison",
                &[
                    ("title", "How it pays for itself"),
                    ("body", "Who pays, and for what"),
                    ("body2", "What it costs to run"),
                ],
            ),
            on(
                "quote",
                "title-body",
                &[
                    ("quote", "What someone who tried it said, word for word"),
                    ("caption", "Who said it"),
                ],
            ),
            on(
                "title-body",
                "agenda",
                &[
                    ("title", "The people behind it"),
                    ("body", "Who does what, and why they can"),
                ],
            ),
            on(
                "title-body",
                "agenda",
                &[
                    ("title", "What you ask for"),
                    ("body", "How much, what it is for, and by when"),
                ],
            ),
        ],
    },
    Purpose {
        name: "thesis-defence",
        label: "Thesis defence",
        steps: &[
            on(
                "title",
                "section",
                &[
                    ("title", "Title of the thesis"),
                    ("subtitle", "Your name, your supervisors and the date"),
                ],
            ),
            on(
                "title-body",
                "agenda",
                &[
                    ("title", "The question"),
                    ("body", "What you asked, and why it matters"),
                ],
            ),
            on(
                "two-columns",
                "comparison",
                &[
                    ("title", "What was known"),
                    ("body", "What earlier work shows"),
                    ("body2", "The gap you set out to fill"),
                ],
            ),
            on(
                "title-body",
                "agenda",
                &[
                    ("title", "How you studied it"),
                    (
                        "body",
                        "The method, the data, and why they fit the question",
                    ),
                ],
            ),
            on(
                "title-image",
                "image-left",
                &[
                    ("title", "The main result"),
                    ("body", "What the figure shows"),
                    ("image", "The figure that shows it"),
                ],
            ),
            on(
                "comparison",
                "two-columns",
                &[
                    ("title", "What the results mean"),
                    ("label", "Contribution"),
                    ("body", "What is new"),
                    ("label2", "Limits"),
                    ("body2", "What they do not show"),
                ],
            ),
            on(
                "title-body",
                "agenda",
                &[
                    ("title", "The answer to the question"),
                    ("body", "Two or three conclusions, and what comes next"),
                ],
            ),
            on(
                "thanks",
                "title",
                &[
                    ("title", "A word of thanks"),
                    ("subtitle", "Who helped, and how to reach you"),
                ],
            ),
        ],
    },
];

/// The purpose called `name`.
pub fn by_name(name: &str) -> Option<&'static Purpose> {
    PURPOSES.iter().find(|p| p.name == name)
}

/// The layout of `theme` a slide goes on: one that has all the slots it needs, by the name asked for when
/// there is a choice, or else the one that has the most of them. A template can have any layouts, and one
/// of a known name can lack a slot.
fn layout_for<'a>(theme: &'a Theme, step: &Step) -> Option<&'a Layout> {
    theme.layouts.iter().min_by_key(|layout| {
        let has = |role: &str| layout.placeholder(role).is_some();
        let held = step.hints.iter().filter(|(role, _)| has(role)).count();
        let name = match layout.name.as_str() {
            n if n == step.layout => 0,
            n if n == step.or => 1,
            _ => 2,
        };
        (Reverse(held), name, layout.placeholders.len())
    })
}

/// The empty slides of `purpose` in `theme`. The first says the deck's `title`, as every new deck's does.
pub(crate) fn slides(purpose: &Purpose, theme: &Theme, title: &str, ids: &mut IdGen) -> Vec<Slide> {
    let mut made: HashSet<String> = HashSet::new();
    let mut slides = Vec::new();
    for (at, step) in purpose.steps.iter().enumerate() {
        let Some(layout) = layout_for(theme, step) else {
            continue;
        };
        let id = ids.fresh(SLIDE, |c| made.contains(c));
        made.insert(id.clone());
        let mut slide = Slide::new(id, layout.name.clone());
        let mut used = HashSet::new();
        for def in &layout.placeholders {
            // A table's or a chart's slot starts with a sample, which an audience would see.
            if def.role == TABLE_ROLE || def.role == CHART_ROLE {
                continue;
            }
            let id = ids.fresh(ELEMENT, |c| used.contains(c));
            used.insert(id.clone());
            let mut element = placeholder_element(def, id, None);
            element.base_mut().hint = step
                .hints
                .iter()
                .find(|(role, _)| *role == def.role)
                .map(|(_, hint)| (*hint).to_owned());
            if let (0, "title", Element::Text(t)) = (at, def.role.as_str(), &mut element) {
                t.text.paragraphs = Text::plain(title).paragraphs;
            }
            slide.elements.push(element);
        }
        slides.push(slide);
    }
    slides
}
