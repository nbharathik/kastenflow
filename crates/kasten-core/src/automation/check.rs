//! What an automation may say. Every refusal is a sentence for the person.

use super::{
    DOLLARS, Draft, Engine, Every, Limits, MINUTES, RUNS_A_DAY, Step, TOKENS, TURNS, When,
};

const MOST_STEPS: usize = 20;
const MOST_TITLE: usize = 200;
const MOST_TEXT: usize = 4_000;
const MOST_PROMPT: usize = 20_000;

fn refuse<T>(why: impl Into<String>) -> Result<T, String> {
    Err(why.into())
}

/// Refuses a draft that must not run, with the reason in a sentence.
pub fn check(draft: &Draft) -> Result<(), String> {
    one_line(&draft.title, "The title")?;
    start(&draft.when)?;
    if draft.steps.is_empty() {
        return refuse("It has no step, so it would do nothing");
    }
    if draft.steps.len() > MOST_STEPS {
        return refuse(format!("It has more than {MOST_STEPS} steps"));
    }
    let asks = |step: &Step| matches!(step, Step::Ask { .. });
    if draft.steps.iter().filter(|step| asks(step)).count() > 1 {
        return refuse("It asks an agent twice: one step may do that");
    }
    if draft.steps.iter().rev().skip(1).any(asks) {
        return refuse("The step that asks an agent comes last");
    }
    for step in &draft.steps {
        one_step(step, &draft.when)?;
    }
    prompt(draft)?;
    limits(&draft.limits)
}

fn prompt(draft: &Draft) -> Result<(), String> {
    let (asks, prompt) = (draft.asks().is_some(), draft.prompt.trim());
    if asks && draft.without_review {
        return refuse("What an agent writes is always looked at first, so review cannot be off");
    }
    if asks && prompt.is_empty() {
        return refuse("It asks an agent, and does not say what");
    }
    if !asks && !prompt.is_empty() {
        return refuse("It has a text for an agent, and no step that asks one");
    }
    if prompt.chars().count() > MOST_PROMPT {
        return refuse(format!(
            "The text for the agent is longer than {MOST_PROMPT} characters"
        ));
    }
    Ok(())
}

/// Text on one line, with something in it.
fn one_line(text: &str, what: &str) -> Result<(), String> {
    if text.trim().is_empty() {
        return refuse(format!("{what} is empty"));
    }
    if text.chars().any(char::is_control) {
        return refuse(format!("{what} is one line of text"));
    }
    if text.chars().count() > MOST_TITLE {
        return refuse(format!("{what} is longer than {MOST_TITLE} characters"));
    }
    Ok(())
}

fn a_tag(tag: &str) -> Result<(), String> {
    one_line(tag, "The tag")?;
    if tag.starts_with('#')
        || tag
            .chars()
            .any(|c| c.is_whitespace() || ",[]{}".contains(c))
    {
        return refuse(format!(
            "“{tag}” is not a tag: write it without # and spaces"
        ));
    }
    Ok(())
}

fn a_project(project: Option<&str>) -> Result<(), String> {
    match project {
        Some(name) if name.is_empty() || crate::slug::slugify(name) != name => {
            refuse(format!("“{name}” is not a project's folder"))
        }
        _ => Ok(()),
    }
}

/// `HH:MM`, as minutes into the day.
pub(super) fn minutes_of(at: &str) -> Option<u16> {
    let (hour, minute) = at.split_once(':')?;
    let two = |part: &str| {
        let plain = part.len() == 2 && part.bytes().all(|b| b.is_ascii_digit());
        plain.then(|| part.parse::<u16>().ok()).flatten()
    };
    let (hour, minute) = (two(hour)?, two(minute)?);
    (hour < 24 && minute < 60).then_some(hour * 60 + minute)
}

fn start(when: &When) -> Result<(), String> {
    match when {
        When::Button | When::Capture => Ok(()),
        When::Tag { tag } => a_tag(tag),
        When::Time {
            every,
            at,
            days,
            day,
        } => {
            if minutes_of(at).is_none() {
                return refuse(format!("“{at}” is not a time of day, such as 09:00"));
            }
            if *every != Every::Week && !days.is_empty() {
                return refuse("Days of the week go with every week only");
            }
            if *every != Every::Month && day.is_some() {
                return refuse("A day of the month goes with every month only");
            }
            match every {
                Every::Day => Ok(()),
                Every::Week if days.is_empty() => {
                    refuse("Every week needs at least one day of the week")
                }
                Every::Week => {
                    let twice = (1..days.len()).any(|i| days[..i].contains(&days[i]));
                    if twice {
                        return refuse("A day of the week is named twice");
                    }
                    Ok(())
                }
                Every::Month => match day {
                    Some(1..=31) => Ok(()),
                    _ => refuse("Every month needs a day from 1 to 31"),
                },
            }
        }
    }
}

fn one_step(step: &Step, when: &When) -> Result<(), String> {
    let of_a_note = matches!(
        step,
        Step::AddTag { .. } | Step::RemoveTag { .. } | Step::Move { .. }
    );
    if of_a_note && matches!(when, When::Time { .. } | When::Button) {
        return refuse(
            "A step that changes a tag or moves a note needs the note that started it: it goes with a capture or a tag",
        );
    }
    match step {
        Step::AddTag { tag } => {
            a_tag(tag)?;
            match when {
                When::Tag { tag: started } if started.to_lowercase() == tag.to_lowercase() => {
                    refuse(format!(
                        "It starts when a note gets #{started} and would add that tag again"
                    ))
                }
                _ => Ok(()),
            }
        }
        Step::RemoveTag { tag } => a_tag(tag),
        Step::Move { project } => a_project(project.as_deref()),
        Step::Journal { text } => {
            if text.trim().is_empty() {
                return refuse("The line for the journal is empty");
            }
            if text.chars().count() > MOST_TEXT {
                return refuse(format!(
                    "The line for the journal is longer than {MOST_TEXT} characters"
                ));
            }
            Ok(())
        }
        Step::Create {
            template,
            title,
            project,
        } => {
            one_line(template, "The template's name")?;
            crate::ops::not_an_action(template).map_err(|err| err.to_string())?;
            one_line(title, "The new page's title")?;
            a_project(project.as_deref())
        }
        Step::Fill { .. } => Ok(()),
        Step::Ask {
            engine,
            provider,
            model,
        } => {
            if provider.is_some() && *engine != Engine::Chat {
                return refuse("Only the chat has a provider to pick");
            }
            if let Some(provider) = provider {
                one_line(provider, "The provider's name")?;
            }
            // It goes to a command line, where a leading dash is an option.
            if let Some(model) = model
                && (model.is_empty()
                    || model.starts_with('-')
                    || model.chars().count() > MOST_TITLE
                    || model.chars().any(|c| c.is_whitespace() || c.is_control()))
            {
                return refuse(format!("“{model}” is not the name of a model"));
            }
            Ok(())
        }
    }
}

fn limits(limits: &Limits) -> Result<(), String> {
    fn within<T: PartialOrd + std::fmt::Display>(
        value: T,
        (least, most): (T, T),
        what: &str,
    ) -> Result<(), String> {
        // Written so that a number that is none is out of range too.
        if value >= least && value <= most {
            return Ok(());
        }
        refuse(format!(
            "The limit of {what} is from {least} to {most}, not {value}"
        ))
    }
    within(limits.turns, TURNS, "turns")?;
    within(limits.minutes, MINUTES, "minutes")?;
    within(limits.tokens, TOKENS, "tokens")?;
    within(limits.dollars, DOLLARS, "dollars")?;
    within(limits.runs_a_day, RUNS_A_DAY, "runs a day")
}
