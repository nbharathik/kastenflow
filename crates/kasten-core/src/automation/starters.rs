//! Automations to start from. Each is a draft like one made by hand: nothing
//! is saved or turned on until the person says so. The window offers the
//! same ones.

use serde::Serialize;

use super::{Draft, Engine, Every, Into, Limits, Report, Step, Weekday, When};

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Starter {
    pub id: String,
    pub title: String,
    /// What it is for, in one line.
    pub about: String,
    pub draft: Draft,
}

const TRIAGE: &str = "Look at the notes in the Inbox. For each one, propose where it belongs:

- the project it fits, if one clearly does
- one or two tags that are already in use
- a clearer title, if it has none

Change nothing you are unsure about. Close with a short list of what you left alone, and why.";

/// Every day, or on `days` of every week.
fn at(at: &str, days: &[Weekday]) -> When {
    When::Time {
        every: if days.is_empty() {
            Every::Day
        } else {
            Every::Week
        },
        at: at.to_owned(),
        days: days.to_vec(),
        day: None,
    }
}

fn starter(id: &str, title: &str, about: &str, when: When, step: Step) -> Starter {
    Starter {
        id: id.to_owned(),
        title: title.to_owned(),
        about: about.to_owned(),
        draft: Draft {
            title: title.to_owned(),
            when,
            steps: vec![step],
            prompt: String::new(),
            limits: Limits::default(),
            without_review: false,
        },
    }
}

pub fn starters() -> Vec<Starter> {
    let fill = |what, into| Step::Fill { what, into };
    let mut triage = starter(
        "inbox-triage",
        "Inbox triage",
        "The built-in chat proposes a home for each note in the Inbox.",
        at("17:00", &[]),
        Step::Ask {
            engine: Engine::Chat,
            provider: None,
            model: None,
        },
    );
    triage.draft.prompt = TRIAGE.to_owned();
    vec![
        starter(
            "weekly-review",
            "Weekly review",
            "A review page with your week filled in, every Friday afternoon.",
            at("16:00", &[Weekday::Friday]),
            fill(Report::WeeklyReview, Into::Page),
        ),
        triage,
        starter(
            "sleeping-projects",
            "Projects that sleep",
            "Projects nothing has changed in for 30 days, in Monday's journal.",
            at("09:00", &[Weekday::Monday]),
            fill(Report::SleepingProjects, Into::Journal),
        ),
        starter(
            "link-suggestions",
            "Link suggestions",
            "Notes that name another note without linking to it, on a page.",
            at("10:00", &[Weekday::Sunday]),
            fill(Report::LinkSuggestions, Into::Page),
        ),
        starter(
            "day-summary",
            "Summary of the day",
            "What you did today, in the journal every evening.",
            at("18:00", &[]),
            fill(Report::DaySummary, Into::Journal),
        ),
    ]
}
