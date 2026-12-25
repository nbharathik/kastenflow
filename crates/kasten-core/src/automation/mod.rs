//! Automations: small files in `automations/` that say when something
//! happens by itself and what it does. The file is the person's (made and
//! changed in the app); whether it is on, when it last ran and what came of
//! it are kept on each computer, outside the vault (`ledger`), so a vault
//! from elsewhere never starts anything.
//!
//! What a run changes is held in a change set until the person looks at it.
//! Only an automation made of the app's own steps may write at once, and
//! only when its file says so.

use serde::{Deserialize, Serialize};

mod check;
mod decide;
pub mod due;
pub mod file;
pub mod fill;
mod keys;
pub mod ledger;
pub mod prompt;
pub mod run;
pub mod schedule;
pub mod starters;
mod state;
pub mod steps;
mod trial;
pub mod twice;

/// The folder automations are kept in.
pub const FOLDER: &str = "automations";
/// The kind a file has there when its frontmatter says `type: automation`.
/// Any other file in the folder is an ordinary note.
pub const KIND: &str = "automation";

/// What starts it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "kebab-case", deny_unknown_fields)]
pub enum When {
    /// At a time of day, `HH:MM` where the person is.
    Time {
        every: Every,
        at: String,
        /// For `week`: the days of the week, at least one.
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        days: Vec<Weekday>,
        /// For `month`: the day, 1 to 31; a shorter month's last day counts.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        day: Option<u8>,
    },
    /// Only when the person presses Run.
    Button,
    /// A new capture in the Inbox.
    Capture,
    /// A note is given this tag.
    Tag { tag: String },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Every {
    Day,
    Week,
    Month,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Weekday {
    Monday,
    Tuesday,
    Wednesday,
    Thursday,
    Friday,
    Saturday,
    Sunday,
}

/// One thing it does. Texts may hold `{{date}}`, and, when a note started
/// it, `{{title}}` and `{{link}}`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "kebab-case", deny_unknown_fields)]
pub enum Step {
    /// These three change the note that started it, so they need one.
    AddTag {
        tag: String,
    },
    RemoveTag {
        tag: String,
    },
    /// To a project's folder; none is the Inbox.
    Move {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        project: Option<String>,
    },
    /// A line in today's journal.
    Journal {
        text: String,
    },
    /// A new page from a template in `templates/`, by name.
    Create {
        template: String,
        title: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        project: Option<String>,
    },
    /// Something the app puts together from the vault, without a model.
    Fill {
        what: Report,
        into: Into,
    },
    /// An agent with the file's text as its prompt. At most one, and last.
    Ask {
        engine: Engine,
        /// For `chat`: a provider's name in the vault's settings.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        provider: Option<String>,
        /// Empty is the engine's own choice.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        model: Option<String>,
    },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Report {
    WeeklyReview,
    /// Active projects nothing has changed in for 30 days.
    SleepingProjects,
    /// Notes that name another note's title without linking to it.
    LinkSuggestions,
    DaySummary,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Into {
    Page,
    Journal,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Engine {
    ClaudeCode,
    Codex,
    /// The app's own chat, with a provider of the vault.
    Chat,
}

/// How far one run, and one day, may go. A run that meets one is stopped.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case", deny_unknown_fields, default)]
pub struct Limits {
    /// Requests to the model.
    pub turns: u32,
    pub minutes: u32,
    /// Tokens read and written together.
    pub tokens: u64,
    /// US dollars, for an engine that tells its cost.
    pub dollars: f64,
    /// Runs a day, whatever starts them, a press of Run left out.
    pub runs_a_day: u32,
}

pub const TURNS: (u32, u32) = (1, 50);
pub const MINUTES: (u32, u32) = (1, 30);
pub const TOKENS: (u64, u64) = (1_000, 1_000_000);
pub const DOLLARS: (f64, f64) = (0.01, 5.0);
pub const RUNS_A_DAY: (u32, u32) = (1, 50);

impl Default for Limits {
    fn default() -> Limits {
        Limits {
            turns: 20,
            minutes: 10,
            tokens: 200_000,
            dollars: 0.5,
            runs_a_day: 10,
        }
    }
}

/// What the person says an automation is: all that the editor changes, and
/// all that the file holds of it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Draft {
    pub title: String,
    pub when: When,
    pub steps: Vec<Step>,
    /// What the agent is asked; empty without an `ask` step.
    #[serde(default)]
    pub prompt: String,
    #[serde(default)]
    pub limits: Limits,
    /// The steps are written at once, without a look. Never with an `ask`.
    #[serde(default)]
    pub without_review: bool,
}

impl Draft {
    /// Its `ask` step, if it has one.
    pub fn asks(&self) -> Option<(Engine, Option<&str>, Option<&str>)> {
        self.steps.iter().find_map(|step| match step {
            Step::Ask {
                engine,
                provider,
                model,
            } => Some((*engine, provider.as_deref(), model.as_deref())),
            _ => None,
        })
    }
}

/// Why a run began.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Why {
    Time,
    /// Its time passed while the app was closed or the computer slept.
    CaughtUp,
    Button,
    Capture,
    Tag,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum RunState {
    Running,
    /// Its changes wait for the person.
    Waiting,
    /// Written: by the person's yes, or at once where the file allows it.
    Applied,
    /// The person threw its changes away.
    Discarded,
    /// It had nothing to change.
    Nothing,
    Failed,
    Stopped,
}

/// One run, as the history keeps it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Run {
    pub id: String,
    /// The automation's file, and its title when it ran.
    pub path: String,
    pub title: String,
    pub why: Why,
    pub state: RunState,
    /// Milliseconds since the Unix epoch.
    pub started: u64,
    pub ended: Option<u64>,
    /// The last sign of life while it runs.
    pub seen: u64,
    /// The notes that started it.
    pub subjects: Vec<String>,
    pub engine: Option<Engine>,
    pub session: String,
    /// Its change set, once it has one with something in it.
    pub changes: Option<String>,
    /// Proposals it left in Review: what a change set cannot show.
    pub proposals: Vec<String>,
    pub read: Vec<String>,
    pub wrote: Vec<String>,
    /// What each step did, in words.
    pub did: Vec<String>,
    /// The agent's closing words.
    pub said: String,
    pub turns: u32,
    pub tokens: u64,
    pub dollars: Option<f64>,
    /// Why it failed or was stopped, in a sentence.
    pub problem: Option<String>,
    /// The newest commit before the run and after it: they differ only when
    /// something was written.
    pub before: Option<String>,
    pub after: Option<String>,
}

/// What an engine is asked, and within what.
pub struct Job<'a> {
    pub kasten: &'a crate::Kasten,
    pub session: &'a crate::agent::Session,
    /// The change set its writes go into (`Kasten::load_changes`).
    pub changes: &'a str,
    pub engine: Engine,
    pub provider: Option<&'a str>,
    pub model: Option<&'a str>,
    pub prompt: &'a str,
    pub limits: Limits,
    pub cancel: &'a std::sync::atomic::AtomicBool,
}

/// What came of it. The changes are in the set, not here.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct Answer {
    pub said: String,
    pub read: Vec<String>,
    pub proposals: Vec<String>,
    pub turns: u32,
    pub tokens: u64,
    pub dollars: Option<f64>,
    /// Why it failed or met a limit. What it had staged is then thrown away.
    pub problem: Option<String>,
}

/// Runs an agent for one job, blocking until it is done. The app starts the
/// command lines and its chat behind this; tests use a stand-in.
pub trait Asker {
    fn ask(&self, job: &Job<'_>) -> Answer;
}
