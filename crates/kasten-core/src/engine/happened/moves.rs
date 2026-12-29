//! What a change was: words, properties or a place; and what a project's own
//! page says now that it did not say before.

use serde_json::{Map, Value};

use super::said;
use super::track::{Held, Track, Tracks, is_markdown};
use crate::engine::Kasten;
use crate::error::Result;
use crate::frontmatter::{read_map, split};
use crate::props::props_of;

/// Keys every save writes, or that other pages' changes write: alone they are no change.
const STAMPS: [&str; 4] = ["updated", "modified", "children_order", "last_edited"];

fn words(body: &str) -> impl Iterator<Item = &str> {
    body.lines().map(str::trim_end).filter(|l| !l.is_empty())
}

fn front(prefix: &str) -> Map<String, Value> {
    let mut map = read_map(prefix).unwrap_or_default();
    for key in STAMPS {
        map.remove(key);
    }
    map
}

impl Tracks<'_> {
    /// What was done to the file in all; None when it ends as it began.
    pub fn what(&self, path: &str, track: &Track, now: &Held) -> Result<Option<&'static str>> {
        let Some((from, was)) = &track.was else {
            return Ok(Some("text"));
        };
        let moved = (from != path).then_some("moved");
        if *now == Held::Blob(*was) {
            return Ok(moved);
        }
        if !is_markdown(path) {
            return Ok(Some("text"));
        }
        let (old, new) = (self.text(&Held::Blob(*was))?, self.text(now)?);
        let (old, new) = (split(&old), split(&new));
        if !words(old.body).eq(words(new.body)) {
            return Ok(Some("text"));
        }
        if moved.is_some() {
            return Ok(moved);
        }
        Ok((front(old.prefix) != front(new.prefix)).then_some("properties"))
    }
}

impl Kasten {
    /// How a project moved on, a few words each, from its page before and now.
    pub(super) fn moves(&self, tracks: &Tracks, track: &Track, now: &Held) -> Result<Vec<String>> {
        let new = props_of(split(&tracks.text(now)?).prefix);
        let Some((_, was)) = &track.was else {
            return Ok(vec!["Started".to_owned()]);
        };
        let old = props_of(split(&tracks.text(&Held::Blob(*was))?).prefix);
        let (old, new) = (
            |key: &str| said(old.get(key)),
            |key: &str| said(new.get(key)),
        );
        let mut out = Vec::new();
        for (key, name, usual) in [
            ("status", "Status", Some("Active")),
            ("health", "Health", None),
        ] {
            let (a, b) = (
                old(key).or(usual.map(str::to_owned)),
                new(key).or(usual.map(str::to_owned)),
            );
            match (a, b) {
                (a, b) if a == b => {}
                (Some(a), Some(b)) => out.push(format!("{name}: {a} to {b}")),
                (None, Some(b)) => out.push(format!("{name}: {b}")),
                (Some(a), None) => out.push(format!("{name}: no longer {a}")),
                (None, None) => {}
            }
        }
        if let Some(id) = new("next_action").filter(|id| old("next_action").as_ref() != Some(id)) {
            let title = match self.path_of_id(&id)? {
                Some(path) => self.vault.read(&path).ok().map(|note| note.meta.title),
                None => None,
            };
            if let Some(title) = title {
                out.push(format!("Next: {title}"));
            }
        }
        if new("last_review").is_some() && new("last_review") != old("last_review") {
            out.push("Reviewed".to_owned());
        }
        Ok(out)
    }
}
