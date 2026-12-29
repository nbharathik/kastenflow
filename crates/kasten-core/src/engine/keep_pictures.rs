//! The pictures of a saved web page, kept in `assets/` after the page itself:
//! the page is saved at once with the addresses the site gave, and once its
//! pictures have come they take the place of those addresses, all in one
//! commit that Undo takes back.

use std::collections::HashMap;

use super::asset_add::{keep, prepare};
use super::{Change, Kasten};
use crate::assets::{AssetSource, NewAsset};
use crate::clip::{WebPicture, web_pictures, with_addresses};
use crate::error::{Error, Result};
use crate::frontmatter::split;
use crate::history::Actor;
use crate::import::relative;
use crate::note::NoteFile;
use crate::ops::{self, Saved};
use crate::rollback::Rollback;
use crate::time::Instant;

impl Kasten {
    /// Keeps `pictures` in `assets/` and points the page `note` (its id or its
    /// path) at them. The page is read as it is now, so whatever was written in
    /// it meanwhile stays: only the exact address of a picture it still shows
    /// is changed, never its words, its code or a link. A picture the page does
    /// not show any more, or that `assets/` does not take, is left out. The
    /// answer is the page, or None when nothing was left to change.
    pub fn keep_pictures(
        &self,
        actor: &Actor,
        note: &str,
        pictures: &[WebPicture],
        now: Instant,
    ) -> Result<Option<NoteFile>> {
        if actor.is_agent() {
            return Err(Error::Invalid(
                "The pictures of a saved page are kept for a person".to_owned(),
            ));
        }
        let meta = NewAsset {
            source: Some(AssetSource::File),
            ..NewAsset::default()
        };
        let ready: Vec<_> = pictures
            .iter()
            .filter_map(|picture| {
                let made = prepare(actor, &picture.name, &picture.bytes, &meta).ok()?;
                Some((picture.address.as_str(), made))
            })
            .collect();
        if ready.is_empty() {
            return Ok(None);
        }
        // The page may have been renamed or filed while its pictures came.
        let moved = self.index().by_id(note)?;
        let path = moved.as_deref().unwrap_or(note);
        let kept = self.apply(actor, "keep_pictures", false, now.millis, |vault| {
            let current = vault.read(path)?;
            let body = split(&current.text).body;
            let shown = web_pictures(body);
            let mut done = Rollback::default();
            let mut paths = Vec::new();
            let mut to = HashMap::new();
            let written = (|| -> Result<Option<NoteFile>> {
                for (address, picture) in &ready {
                    if !shown.iter().any(|have| have == address) {
                        continue;
                    }
                    let kept = keep(vault, picture, now, &mut |_, _| Ok(()))?;
                    done.append(kept.undo);
                    paths.extend(kept.paths);
                    to.insert(*address, relative(path, &kept.added.path));
                }
                if to.is_empty() {
                    return Ok(None);
                }
                let body = with_addresses(body, &to);
                match ops::save_body(vault, path, &body, &current.hash, now)? {
                    Saved::Written { note } => Ok(Some(note)),
                    _ => Err(Error::Invalid(
                        "The page changed while its pictures were kept".to_owned(),
                    )),
                }
            })();
            match written {
                Ok(Some(note)) => {
                    paths.push(path.to_owned());
                    Ok(Change {
                        message: format!("pictures: {}", note.meta.title),
                        paths,
                        value: Some(note),
                    })
                }
                Ok(None) => Ok(Change {
                    message: String::new(),
                    paths: vec![],
                    value: None,
                }),
                Err(err) => {
                    done.put_back();
                    Err(err)
                }
            }
        })?;
        Ok(kept.map(|note| self.remembered(note)))
    }
}
