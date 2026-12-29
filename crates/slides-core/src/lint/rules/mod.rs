//! The rules. Each is a function of a slide's scene that adds what it finds
//! to a sink; the sink keeps one issue for each thing a rule found in an
//! element (or in a composite as a whole) and puts them in the fixed order.

mod colours;
mod content;
mod contrast;
mod families;
mod flow;
mod layout;
mod links;
mod overlap;
mod pictures;
mod space;
mod tables;
mod text;

pub use flow::Flow;
#[cfg(test)]
pub(crate) use links::link_problem;

use crate::model::Element;

use super::Options;
use super::model::{Issue, Severity};
use super::scene::Scene;

/// A rule, for the table of rules.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct RuleInfo {
    pub name: &'static str,
    pub severity: Severity,
    /// When it fires, in a sentence.
    pub summary: &'static str,
}

const fn rule(name: &'static str, severity: Severity, summary: &'static str) -> RuleInfo {
    RuleInfo {
        name,
        severity,
        summary,
    }
}

/// Every rule, errors first: the order issues are reported in.
pub const RULES: [RuleInfo; 23] = [
    rule(
        "text-overflow",
        Severity::Error,
        "Text is taller or wider than its box, or a word than its column.",
    ),
    rule(
        "off-slide",
        Severity::Error,
        "Sticks out of the slide (one that covers it, or is named `bleed`, may).",
    ),
    rule(
        "unresolved-citation",
        Severity::Error,
        "A citation key is not in the reference list.",
    ),
    rule(
        "font-missing",
        Severity::Error,
        "The font is not the theme's or bundled.",
    ),
    rule(
        "broken-link",
        Severity::Error,
        "A link to a missing slide or a bad address.",
    ),
    rule(
        "overlap",
        Severity::Warning,
        "Text over text, or partly over a shape.",
    ),
    rule(
        "min-font",
        Severity::Warning,
        "Text under 14 pt, a citation under 8 pt.",
    ),
    rule(
        "contrast",
        Severity::Warning,
        "Under 4.5:1 with what is behind (3:1 from 24 pt).",
    ),
    rule(
        "margin",
        Severity::Warning,
        "Content under 24 units from an edge.",
    ),
    rule(
        "empty-placeholder",
        Severity::Warning,
        "A slot of the layout was left empty.",
    ),
    rule(
        "empty-text-box",
        Severity::Warning,
        "A text box of its own is empty.",
    ),
    rule(
        "step-orphan",
        Severity::Warning,
        "A change at a step the slide lacks.",
    ),
    rule(
        "pptx-unsafe",
        Severity::Warning,
        "PowerPoint or Google Slides cannot read it: Morph, video, a timer, inline math, an embed with no snapshot.",
    ),
    rule(
        "media-url",
        Severity::Warning,
        "A video or sound address with a ? or # part.",
    ),
    rule(
        "near-miss-align",
        Severity::Info,
        "Two edges 1 to 6 units apart.",
    ),
    rule(
        "half-empty",
        Severity::Info,
        "Content stops high up the slide.",
    ),
    rule(
        "repeats-title",
        Severity::Info,
        "A text only says the title again.",
    ),
    rule(
        "same-layout",
        Severity::Info,
        "Three slides alike in a row.",
    ),
    rule(
        "only-bullets",
        Severity::Info,
        "Nearly every slide is only bullets.",
    ),
    rule("word-count", Severity::Info, "More than 60 words."),
    rule(
        "many-colours",
        Severity::Info,
        "More than 3 strong colours.",
    ),
    rule(
        "text-on-picture",
        Severity::Info,
        "Text on a picture with no fill behind it.",
    ),
    rule(
        "missing-alt",
        Severity::Info,
        "A picture has no alternative text.",
    ),
];

/// The rules about how a slide looks and reads, not about something broken: what makes it dull or
/// tiring to look at. All of them are info.
pub const DESIGN: [&str; 7] = [
    "half-empty",
    "repeats-title",
    "same-layout",
    "only-bullets",
    "word-count",
    "many-colours",
    "text-on-picture",
];

/// The position of a rule in the table.
pub fn rank_of(name: &str) -> usize {
    RULES
        .iter()
        .position(|r| r.name == name)
        .unwrap_or(RULES.len())
}

/// What a rule found.
pub struct Found<'a> {
    pub rule: &'static str,
    /// Where the thing stands on the slide: 0 for the slide itself, else one more than its place in the stack.
    pub order: usize,
    /// What makes two findings of a rule the same one.
    pub key: &'a str,
    /// Lower is worse.
    pub rank: f64,
    /// The element of the slide's list it is about.
    pub element: Option<&'a str>,
    pub message: String,
    pub hint: &'a str,
}

struct Draft {
    key: String,
    rule: usize,
    order: usize,
    /// Lower is worse; of drafts with the same key the worst is kept.
    rank: f64,
    issue: Issue,
}

/// Collects what the rules find on one slide.
pub struct Sink {
    slide: String,
    drafts: Vec<Draft>,
}

impl Sink {
    pub fn new(slide: &str) -> Sink {
        Sink {
            slide: slide.to_owned(),
            drafts: Vec::new(),
        }
    }

    /// Adds an issue. Of several with the same rule and `key`, the one with
    /// the lowest `rank` is kept, so a composite of many parts is reported
    /// once, for its worst part.
    pub fn add(&mut self, found: Found) {
        let at = rank_of(found.rule);
        let severity = RULES.get(at).map_or(Severity::Info, |r| r.severity);
        let draft = Draft {
            key: format!("{}|{}", found.rule, found.key),
            rule: at,
            order: found.order,
            rank: found.rank,
            issue: Issue {
                rule: found.rule.to_owned(),
                severity,
                slide: self.slide.clone(),
                element: found.element.map(str::to_owned),
                message: found.message,
                hint: Some(found.hint.to_owned()).filter(|h| !h.is_empty()),
            },
        };
        match self.drafts.iter_mut().find(|d| d.key == draft.key) {
            Some(kept) if draft.rank < kept.rank => *kept = draft,
            Some(_) => {}
            None => self.drafts.push(draft),
        }
    }

    /// The issues in the fixed order: severity, then the table of rules, then
    /// the stack, then the words.
    pub fn finish(mut self) -> Vec<Issue> {
        self.drafts.sort_by(|a, b| {
            let (sa, sb) = (a.issue.severity, b.issue.severity);
            sa.cmp(&sb)
                .then(a.rule.cmp(&b.rule))
                .then(a.order.cmp(&b.order))
                .then_with(|| a.issue.message.cmp(&b.issue.message))
        });
        self.drafts.into_iter().map(|d| d.issue).collect()
    }
}

/// What running the rules on a slide left to say.
#[derive(Default)]
pub struct Outcome {
    /// Text elements the measures had nothing for.
    pub unmeasured: usize,
}

/// Runs every rule on a slide.
pub fn run(scene: &Scene, options: &Options, sink: &mut Sink) -> Outcome {
    let mut outcome = Outcome::default();
    if let Some(measures) = options.measures {
        outcome.unmeasured = text::overflow(scene, measures, sink);
    }
    layout::off_slide(scene, sink);
    if let Some(refs) = options.refs {
        content::citations(scene, refs, sink);
    }
    families::missing(scene, sink);
    links::broken_links(scene, sink);
    links::media_addresses(scene, sink);
    overlap::overlap(scene, sink);
    text::min_font(scene, sink);
    contrast::contrast(scene, sink);
    layout::margin(scene, sink);
    content::empty_placeholders(scene, sink);
    content::empty_text_boxes(scene, sink);
    content::step_orphans(scene, sink);
    content::pptx_unsafe(scene, sink);
    overlap::near_miss(scene, sink);
    space::half_empty(scene, sink);
    text::repeats_title(scene, sink);
    text::word_count(scene, sink);
    colours::many_colours(scene, sink);
    pictures::text_on_picture(scene, sink);
    content::missing_alt(scene, sink);
    outcome
}

/// The id an issue names for a leaf: the element of the slide's list it is in.
pub(super) fn element_of<'a>(scene: &'a Scene, unit: usize) -> &'a str {
    scene.units[unit].id
}

/// Every element of a list and of the groups in it, depth first.
pub(super) fn each<'a>(list: &'a [Element], f: &mut impl FnMut(&'a Element)) {
    for e in list {
        f(e);
        each(e.children(), f);
    }
}
