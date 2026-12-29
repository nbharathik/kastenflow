//! Animations in the deck store: read from their files, written and checked in
//! the app's window (see `animation_window`), and kept with the change to the
//! deck that shows them. The file waits here until the deck is saved, so a
//! place that turns out not to be there, a refused change or a limit leaves
//! nothing in `assets/`, and one undo takes the file and the slide's change
//! back together.

use kasten_core::agent::AgentOp;
use kasten_core::animation::{self, Animation, AnimationEdit, EXT, NewAnimation};
use kasten_core::{Instant, slugify};
use serde_json::{Map, Value, json};
use slides_core::agent::{
    AnimationFacts, AnimationJob, AnimationRan, AnimationStep, Saved, StoreError, StoreResult,
};

use super::store::{KastenStore, Ran, Review, failed, waiting};
use super::{animation_window, marks, pptx};

/// A file that goes in with the next save of the deck.
pub(super) struct Held {
    /// What the deck calls it until it is kept: a name nothing else has.
    path: String,
    name: String,
    bytes: Vec<u8>,
}

fn facts(file: &Animation) -> AnimationFacts {
    AnimationFacts {
        title: file.title().to_owned(),
        description: file.description().map(str::to_owned),
        width: file.width,
        height: file.height,
        steps: file
            .steps()
            .into_iter()
            .map(|step| AnimationStep {
                name: step.name,
                seconds: step.seconds,
                auto: step.auto,
            })
            .collect(),
        inputs: file
            .inputs()
            .into_iter()
            .filter_map(|input| serde_json::to_value(input).ok())
            .collect(),
        code: file.code.clone(),
        drawn: file.is_drawn(),
    }
}

/// The settings a job gives, by their keys in the file.
fn settings_of(job: &AnimationJob) -> Map<String, Value> {
    let mut out = Map::new();
    if let Some(title) = &job.title {
        out.insert("title".to_owned(), json!(title));
    }
    if let Some(description) = &job.description {
        out.insert("description".to_owned(), json!(description));
    }
    if let Some(inputs) = &job.inputs {
        out.insert("inputs".to_owned(), json!(inputs));
    }
    for (key, side) in [("width", job.width), ("height", job.height)] {
        if let Some(side) = side {
            out.insert(key.to_owned(), json!(side));
        }
    }
    out
}

impl KastenStore<'_> {
    /// The text of the animation at `path`, as the chat sees it when it previews its changes.
    fn animation_text(&self, path: &str) -> StoreResult<String> {
        match super::code_window::staged_text(self.stage, self.kasten, path) {
            Some(text) => Ok(text),
            None => Ok(self.kasten.animation(path).map_err(failed)?.text),
        }
    }

    pub(super) fn animation_at(&self, path: &str) -> Option<AnimationFacts> {
        let text = self.animation_text(path).ok()?;
        Some(facts(&animation::read(&text).ok()?))
    }

    /// Writes the file a job asks for and has it run once in the app's window; a program and inputs that are as they
    /// were when the still was drawn, at the size it was drawn, are not run again.
    pub(super) fn check_animation(&self, job: &AnimationJob) -> StoreResult<AnimationRan> {
        let mut size = None;
        let text = match &job.from {
            Some(path) => {
                let old = self.animation_text(path)?;
                size = animation::read(&old)
                    .ok()
                    .map(|file| (file.width, file.height));
                let change = AnimationEdit {
                    code: job.code.clone(),
                    settings: Some(settings_of(job)),
                    still: None,
                };
                animation::edit(&old, &change)
            }
            None => animation::write(&NewAnimation {
                settings: settings_of(job),
                code: job.code.clone().unwrap_or_default(),
                still: None,
            }),
        }
        .map_err(failed)?;
        let read = animation::read(&text).map_err(failed)?;
        let (text, said, sheet) = if read.is_drawn() && size == Some((read.width, read.height)) {
            let said = "Its program and inputs are as they were, so it was not run again.";
            (text, said.to_owned(), None)
        } else {
            let deck = self.resolve(&job.deck)?;
            let checked = animation_window::check(
                self.kasten,
                self.stage,
                self.session,
                self.cancel,
                &deck,
                &text,
            )?;
            let mut settings = checked.settings;
            // Words an agent or a person wrote about it stay; the program's own fill the gap.
            if read.description().is_some() {
                settings.remove("description");
            }
            let drawn = AnimationEdit {
                code: None,
                settings: Some(settings),
                still: Some(checked.still),
            };
            let text = animation::edit(&text, &drawn).map_err(failed)?;
            (text, checked.said, checked.sheet)
        };
        let facts = facts(&animation::read(&text).map_err(failed)?);
        Ok(AnimationRan {
            name: format!("{}{EXT}", slugify(&facts.title)),
            text,
            facts,
            said,
            sheet,
        })
    }

    pub(super) fn hold(&mut self, name: &str, bytes: &[u8]) -> StoreResult<String> {
        self.session()?;
        let id = (crate::bridge::platform().random_id)()
            .map_err(|error| StoreError::Io(error.to_string()))?;
        let path = format!("assets/{id}{EXT}");
        self.held = Some(Held {
            path: path.clone(),
            name: name.to_owned(),
            bytes: bytes.to_vec(),
        });
        Ok(path)
    }

    pub(super) fn held_bytes(&self, path: &str) -> Option<Vec<u8>> {
        let held = self.held.as_ref().filter(|held| held.path == path)?;
        Some(held.bytes.clone())
    }

    /// Saves the deck at `path` (made from `base`) with the file it names for the first time.
    pub(super) fn save_with(
        &mut self,
        held: Held,
        path: &str,
        base: String,
        text: &str,
    ) -> StoreResult<Saved> {
        let session = self.session()?;
        let now = Instant::now();
        let (tool, summary) = (self.request.tool.clone(), self.request.summary.clone());
        let sent = self.request.sent;
        let edit = |at: &str| {
            let text = pptx::renamed(text.to_owned(), &[(held.path.clone(), at.to_owned())]);
            AgentOp::EditDeck {
                path: path.to_owned(),
                tool: tool.clone(),
                summary: summary.clone(),
                base: base.clone(),
                marked: marks::marked(&base, &text, session, now),
                text,
                sent,
            }
        };
        let ran = if self.stage.is_some() {
            let at = self.stage_picture(&held.name, &held.bytes)?;
            self.run(&edit(&at))?
        } else {
            match self
                .kasten
                .agent_edit_deck_with(session, (&held.name, &held.bytes), edit, now)
                .map_err(failed)?
            {
                kasten_core::Outcome::PendingReview { proposal, reason } => {
                    self.review = Some(Review { proposal, reason });
                    Ran::Waiting
                }
                kasten_core::Outcome::Done { result }
                | kasten_core::Outcome::Staged { result, .. } => Ran::Done(result),
            }
        };
        match ran {
            Ran::Done(_) => Ok(Saved::Written(self.fetch(path)?)),
            Ran::Waiting => Err(waiting()),
        }
    }
}
