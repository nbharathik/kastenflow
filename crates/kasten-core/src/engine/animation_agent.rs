//! Animations and agents: a new one with its place on a page or a slide, and
//! a change to one, weighed, shown and run like every agent op. The file and
//! the place it goes into are one change: one commit, one undo, and when any
//! part of it fails nothing is left behind.

use std::fmt::Write as _;

use serde_json::{Map, Value, json};
use slides_assets::sidecar_path;

use super::agent_refusals::locked_for_agents;
use super::animations::{file_of, text_of, title_in, write_with};
use super::asset_add::{keep, prepare};
use super::boards::project_of;
use super::deck_agent::{applied, one_line, title_or_name};
use super::deck_limits::slides_taken_out;
use super::review::Preview;
use super::stage::renamed;
use super::{Change, Kasten};
use crate::agent::{AgentOp, ChangeSet, Target};
use crate::animation::{self, AnimationEdit, EXT, NewAnimation};
use crate::assets::NewAsset;
use crate::deck;
use crate::diff::unified;
use crate::error::{Error, Result};
use crate::frontmatter::split;
use crate::history::{Actor, FileChange};
use crate::note::NoteFile;
use crate::ops;
use crate::rollback::Rollback;
use crate::sections::append_under;
use crate::slug::slugify;
use crate::time::Instant;
use crate::vault::Vault;

/// The most of a setting's value the words of a review say.
const VALUE_CHARS: usize = 300;

fn invalid(why: impl Into<String>) -> Error {
    Error::Invalid(why.into())
}

/// The text of the file `op` makes, with its title.
pub(super) fn new_file(op: &AgentOp) -> Result<(String, String)> {
    let AgentOp::MakeAnimation {
        settings,
        code,
        still,
        ..
    } = op
    else {
        return Err(invalid("This makes no animation"));
    };
    let still = match still {
        Some(still) => still.clone(),
        None => animation::undrawn_still(settings)?,
    };
    let text = animation::write(&NewAnimation {
        settings: settings.clone(),
        code: code.clone(),
        still: Some(still),
    })?;
    let title = one_line(&title_in("", &text));
    Ok((text, title))
}

/// The name a new file asks for; `keep` numbers it when it is taken.
pub(super) fn name_for(title: &str) -> String {
    format!("{}{EXT}", slugify(title))
}

/// What `op` makes of the file that says `before`: refused when somebody
/// wrote in it since the agent read it. A picture drawn since is no reason.
pub(super) fn edited(before: &str, op: &AgentOp) -> Result<String> {
    let AgentOp::EditAnimation {
        base,
        code,
        settings,
        still,
        ..
    } = op
    else {
        return Err(invalid("This changes no animation"));
    };
    if animation::version(before)? != *base {
        return Err(invalid(
            "This animation changed since it was read, so nothing was changed. Look at it again and make the change on what it says now",
        ));
    }
    animation::edit(
        before,
        &AnimationEdit {
            code: code.clone(),
            settings: settings.clone(),
            still: still.clone(),
        },
    )
}

/// `place` with the file at `to` where it says `from`.
pub(super) fn placed_at(place: &AgentOp, from: &str, to: &str) -> AgentOp {
    let mut place = place.clone();
    if from != to {
        match &mut place {
            AgentOp::Append { markdown, .. } => *markdown = renamed(markdown, from, to),
            AgentOp::EditDeck { text, marked, .. } => {
                *text = renamed(text, from, to);
                *marked = marked.as_deref().map(|text| renamed(text, from, to));
            }
            _ => {}
        }
    }
    place
}

/// The settings in words, one to a line. What a run fills in says nothing
/// about the change.
fn settings_words(settings: &Map<String, Value>, besides: &[&str]) -> String {
    let mut out = String::new();
    for (key, value) in settings {
        if ["still", "steps"].contains(&key.as_str()) || besides.contains(&key.as_str()) {
            continue;
        }
        let said = match value {
            Value::Null => "taken out".to_owned(),
            Value::String(text) => format!("“{}”", one_line(text)),
            other => other.to_string(),
        };
        let short: String = said.chars().take(VALUE_CHARS).collect();
        let more = if short.len() < said.len() { "…" } else { "" };
        let _ = write!(out, "\n{key}: {short}{more}");
    }
    out
}

/// Two words of one thing: “the code” and “the description” and so on.
fn changed_parts(op: &AgentOp) -> String {
    let AgentOp::EditAnimation { code, settings, .. } = op else {
        return String::new();
    };
    let mut parts = Vec::new();
    if code.is_some() {
        parts.push("the code".to_owned());
    }
    for key in settings.iter().flat_map(Map::keys) {
        if !["still", "steps"].contains(&key.as_str()) {
            parts.push(format!("the {key}"));
        }
    }
    match parts.split_last() {
        None => "its picture".to_owned(),
        Some((one, [])) => one.clone(),
        Some((last, rest)) => format!("{} and {last}", rest.join(", ")),
    }
}

/// What a place wrote: the file changed, and the note to remember.
struct Placed {
    path: String,
    title: String,
    note: Option<NoteFile>,
}

impl Kasten {
    /// The path a new animation with this title would get now, in the vault
    /// and beside what a chat has staged.
    pub fn new_animation_path(&self, title: &str, set: Option<&ChangeSet>) -> Result<String> {
        let besides = set
            .iter()
            .flat_map(|set| set.assets.iter().map(|held| held.provisional.clone()))
            .collect();
        prepare(
            &Actor::Human,
            &name_for(title),
            title.as_bytes(),
            &NewAsset::default(),
        )?
        .planned_path(&self.vault, &besides)
    }

    /// The pages, boards and decks that show the animation at `path`.
    pub(super) fn shown_in(&self, path: &str) -> Result<Vec<String>> {
        let used = self.asset_usage(path)?;
        let places = used.notes.into_iter().chain(used.boards).map(|p| p.path);
        Ok(places
            .chain(used.decks.into_iter().map(|d| d.path))
            .collect())
    }

    /// What no mode or approval lifts for an animation: a file that cannot be
    /// written, a place that is none, and a change to what a locked page shows.
    pub(super) fn animation_refusals(&self, op: &AgentOp) -> Result<()> {
        match op {
            AgentOp::MakeAnimation { asset, place, .. } => {
                new_file(op)?;
                file_of(&self.vault, asset)?;
                let names_it = match place.as_deref() {
                    None => true,
                    Some(AgentOp::Append { markdown, .. }) => markdown.contains(asset.as_str()),
                    Some(AgentOp::EditDeck { text, .. }) => text.contains(asset.as_str()),
                    Some(_) => false,
                };
                if !names_it {
                    return Err(invalid(
                        "A new animation goes under a heading of a page or on a slide",
                    ));
                }
            }
            AgentOp::EditAnimation { path, .. } => {
                for at in self.shown_in(path)? {
                    if crate::note_name::is_note(&at)
                        && let Ok(note) = self.vault.read(&at)
                        && locked_for_agents(&note)
                    {
                        return Err(invalid(format!(
                            "“{}” is locked and shows this animation, so an agent cannot change it. Make another one instead",
                            note.meta.title
                        )));
                    }
                }
            }
            _ => {}
        }
        Ok(())
    }

    /// Where a new animation goes, in words: ` and put it under “Search” of “Algorithms”`.
    fn place_words(&self, place: Option<&AgentOp>) -> (Option<Target>, String) {
        match place {
            Some(AgentOp::Append { path, heading, .. }) => {
                let title = self
                    .vault
                    .read(path)
                    .map_or_else(|_| path.clone(), |note| note.meta.title);
                let words = match heading {
                    Some(heading) => {
                        let heading = heading.trim().trim_start_matches('#').trim();
                        format!(" and put it under “{heading}” of “{title}”")
                    }
                    None => format!(" and put it at the end of “{title}”"),
                };
                let path = path.clone();
                (Some(Target { path, title }), words)
            }
            Some(AgentOp::EditDeck { path, text, .. }) => {
                let title = title_or_name(text, path);
                let words = format!(" and put it on a slide of “{title}”");
                let path = path.clone();
                (Some(Target { path, title }), words)
            }
            _ => (None, String::new()),
        }
    }

    /// What `op` does, in one line for the staged changes of a chat.
    pub(super) fn animation_words(&self, op: &AgentOp, title: &str) -> String {
        match op {
            AgentOp::MakeAnimation { place, .. } => format!(
                "Make the animation “{title}”{}",
                self.place_words(place.as_deref()).1
            ),
            _ => format!("Change {} of the animation “{title}”", changed_parts(op)),
        }
    }

    /// What a reviewer sees: what it does in words, and the code before and
    /// after. The picture is in the op itself.
    pub(super) fn animation_preview(&self, op: &AgentOp) -> Result<Option<Preview>> {
        Ok(match op {
            AgentOp::MakeAnimation {
                settings,
                code,
                asset,
                place,
                ..
            } => {
                let (_, title) = new_file(op)?;
                if let Some(place) = place {
                    // A place that cannot be written is said now, not when a person accepts it.
                    self.preview(place)?;
                }
                let words = format!(
                    "{}{}",
                    self.animation_words(op, &title),
                    settings_words(settings, &["title"])
                );
                let (target, _) = self.place_words(place.as_deref());
                Some(Preview {
                    target: Some(target.unwrap_or(Target {
                        path: asset.clone(),
                        title,
                    })),
                    before: None,
                    after: Some(code.clone()),
                    diff: format!("{words}\n\n{}", unified(asset, "", code, 3)),
                })
            }
            AgentOp::EditAnimation {
                path,
                code,
                settings,
                ..
            } => {
                let before = text_of(&self.vault, path)?;
                edited(&before, op)?;
                let title = one_line(&title_in(path, &before));
                let mut diff = self.animation_words(op, &title);
                if let Some(settings) = settings {
                    diff.push_str(&settings_words(settings, &[]));
                }
                let old = animation::read(&before)?.code;
                if let Some(code) = code {
                    diff = format!("{diff}\n\n{}", unified(path, &old, code, 3));
                }
                Some(Preview {
                    target: Some(Target {
                        path: path.clone(),
                        title,
                    }),
                    before: code.is_some().then_some(old),
                    after: code.clone(),
                    diff,
                })
            }
            _ => None,
        })
    }

    /// Runs an animation op as `actor`; what the agent is told comes back.
    pub(super) fn animation_execute(
        &self,
        actor: &Actor,
        op: &AgentOp,
        now: Instant,
    ) -> Result<Value> {
        match op {
            AgentOp::MakeAnimation { asset, place, .. } => {
                self.make_animation(actor, op, asset, place.as_deref(), now)
            }
            AgentOp::EditAnimation { path, .. } => {
                let (text, changed) = self.apply(actor, op.name(), false, now.millis, |vault| {
                    let before = text_of(vault, path)?;
                    let after = edited(&before, op)?;
                    let same = after == before;
                    let mut done = Rollback::default();
                    let paths = if same {
                        Vec::new()
                    } else {
                        write_with(vault, &mut done, path, &before, &after).inspect_err(|_| {
                            std::mem::take(&mut done).put_back();
                        })?
                    };
                    Ok(Change {
                        message: format!("animation: edit {}", one_line(&title_in(path, &after))),
                        paths,
                        value: (after, !same),
                    })
                })?;
                let mut told = told(path, &text)?;
                told["changed"] = json!(changed);
                Ok(told)
            }
            other => Err(invalid(format!("{} is not an animation op", other.name()))),
        }
    }

    fn make_animation(
        &self,
        actor: &Actor,
        op: &AgentOp,
        asset: &str,
        place: Option<&AgentOp>,
        now: Instant,
    ) -> Result<Value> {
        let (text, title) = new_file(op)?;
        let name = name_for(&title);
        let picture = prepare(actor, &name, text.as_bytes(), &NewAsset::default())?;
        let (path, placed) = self.apply(actor, op.name(), false, now.millis, |vault| {
            let mut allowance = self.allowance(actor, now);
            let kept = keep(vault, &picture, now, &mut |name, len| {
                allowance
                    .as_mut()
                    .map_or(Ok(()), |room| room.take(name, len))
            })?;
            let path = kept.added.path;
            let mut paths = kept.paths;
            let placed = place
                .map(|place| {
                    self.place_animation(vault, actor, &placed_at(place, asset, &path), now)
                })
                .transpose();
            let placed = match placed {
                Ok(placed) => placed,
                Err(err) => {
                    kept.undo.put_back();
                    return Err(err);
                }
            };
            if let Some(room) = &allowance {
                self.count_pictures(actor, room, now);
            }
            let whither = placed
                .as_ref()
                .map(|at| format!(" in {}", one_line(&at.title)))
                .unwrap_or_default();
            paths.extend(placed.iter().map(|at| at.path.clone()));
            Ok(Change {
                message: format!("animation: make {title}{whither}"),
                paths,
                value: (path, placed),
            })
        })?;
        let mut told = told(&path, &text)?;
        if let Some(at) = placed {
            told["in"] = json!(at.path);
            if let Some(note) = at.note {
                self.remembered(note);
            }
        }
        Ok(told)
    }

    /// Writes the page or the deck a new animation goes into: the last file of
    /// its change, so there is nothing of it to put back.
    fn place_animation(
        &self,
        vault: &Vault,
        actor: &Actor,
        place: &AgentOp,
        now: Instant,
    ) -> Result<Placed> {
        match place {
            AgentOp::Append {
                path,
                markdown,
                heading,
            } => {
                let current = vault.read(path)?;
                let body = append_under(split(&current.text).body, markdown, heading.as_deref())?;
                let note = ops::save_body(vault, path, &body, &current.hash, now)?
                    .note()
                    .clone();
                Ok(Placed {
                    path: path.clone(),
                    title: note.meta.title.clone(),
                    note: Some(note),
                })
            }
            AgentOp::EditDeck {
                path,
                tool,
                base,
                text,
                marked,
                ..
            } => {
                let written = match (actor, marked) {
                    (Actor::Agent { .. }, Some(marked)) => marked,
                    _ => text,
                };
                let current = deck::read_deck(vault, path)?;
                let text = applied(base, written, &current.text)?;
                deck::head_of(&text)?;
                deck::check_structure(&text)?;
                crate::atomic::write_atomic(&vault.file_of(path, &[".deck"])?, text.as_bytes())?;
                let took = slides_taken_out(tool, &current.text, &text);
                self.count_slides_taken_out(actor, took, now);
                Ok(Placed {
                    path: path.clone(),
                    title: title_or_name(&text, path),
                    note: None,
                })
            }
            other => Err(invalid(format!(
                "An animation is not placed by {}",
                other.name()
            ))),
        }
    }

    /// `changes`, where an animation the app has drawn since counts as the
    /// commit left it: what it left is then the file with its new picture. A
    /// file that cannot be read stays as it is, and the plan says why.
    pub(super) fn as_drawn_since(&self, vault: &Vault, changes: &[FileChange]) -> Vec<FileChange> {
        let drawn = |change: &FileChange| {
            let file = vault.committed_file(&change.path).ok()?;
            let current = crate::atomic::read_if_there(&file).ok()?;
            self.only_drawn_since(change, &current, changes)
                .then_some(current)
        };
        changes
            .iter()
            .map(|change| {
                let mut change = change.clone();
                if change.path.contains(EXT)
                    && let Some(current) = drawn(&change)
                {
                    change.after = current;
                }
                change
            })
            .collect()
    }

    /// Whether `current` is what the commit left at `change.path`, but for the
    /// picture the app has drawn of an animation since. That drawing is no
    /// edit of anybody's, so it does not stand in the way of an undo.
    fn only_drawn_since(
        &self,
        change: &FileChange,
        current: &Option<Vec<u8>>,
        changes: &[FileChange],
    ) -> bool {
        let (Some(after), Some(current)) = (&change.after, current) else {
            return false;
        };
        let (Ok(after), Ok(current)) = (std::str::from_utf8(after), std::str::from_utf8(current))
        else {
            return false;
        };
        if animation::is_path(&change.path) {
            return animation::only_drawn(after, current);
        }
        // The sidecar of such a file: it notes the size and the hash of what was drawn.
        let of_a_drawn_one = changes.iter().any(|other| {
            animation::is_path(&other.path)
                && sidecar_path(&other.path).as_deref() == Some(change.path.as_str())
                && text_of(&self.vault, &other.path).is_ok_and(|now| {
                    let was = other
                        .after
                        .as_deref()
                        .and_then(|t| std::str::from_utf8(t).ok());
                    was.is_some_and(|was| was == now || animation::only_drawn(was, &now))
                })
        });
        let card = |text: &str| {
            let mut card = serde_json::from_str::<Map<String, Value>>(text).ok()?;
            card.remove("sha256");
            card.remove("bytes");
            Some(card)
        };
        of_a_drawn_one && card(after).is_some_and(|card_after| card(current) == Some(card_after))
    }

    /// The projects whose modes hold for a change to the animation at `path`.
    pub(super) fn animation_projects(&self, path: &str) -> Result<Vec<Option<String>>> {
        Ok(self
            .shown_in(path)?
            .iter()
            .map(|at| project_of(at))
            .collect())
    }
}

/// What an agent is told of an animation it wrote.
pub(super) fn told(path: &str, text: &str) -> Result<Value> {
    let file = animation::read(text)?;
    Ok(json!({
        "path": path,
        "hash": animation::version(text)?,
        "markdown": animation::markdown_for(None, file.title(), path),
        "drawn": file.is_drawn(),
    }))
}
