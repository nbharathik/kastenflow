//! A picture of an area of a web page, taken in the browser: kept in
//! `assets/` with a card that shows it and says where and when it is from,
//! all as one commit. The card is a capture like the others.

use super::capture::source_line;
use super::escape::plain;
use super::{Target, WebCapture};
use crate::assets::{AssetSource, NewAsset};
use crate::engine::Kasten;
use crate::engine::asset_add::{keep, prepare};
use crate::error::{Error, Result};
use crate::history::Actor;
use crate::import::relative;
use crate::note::NoteFile;
use crate::time::Instant;

/// The biggest picture taken: more than a whole screen of a big monitor.
const MAX_PNG: usize = 12 << 20;
/// How every PNG begins.
const PNG: &[u8] = b"\x89PNG\r\n\x1a\n";

/// What the browser took: the page's address and title, the picture as a PNG,
/// the day it was taken (`YYYY-MM-DD`; today when left out, as a picture can
/// wait in the browser for a while), how it came and tags for the card.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct AreaPicture {
    pub url: String,
    pub title: String,
    pub png: Vec<u8>,
    pub day: Option<String>,
    pub via: String,
    pub tags: Vec<String>,
}

impl Kasten {
    /// Keeps a picture of an area as a card in the inbox or a project, with
    /// the picture in `assets/`. A page is no place for it: it has no card
    /// that could say where the picture is from.
    pub fn capture_picture(
        &self,
        actor: &Actor,
        picture: &AreaPicture,
        target: &Target,
        now: Instant,
    ) -> Result<NoteFile> {
        let checked = WebCapture {
            url: picture.url.clone(),
            title: picture.title.clone(),
            via: picture.via.clone(),
            tags: picture.tags.clone(),
            ..WebCapture::default()
        }
        .check()?;
        let size = slides_assets::probe::dimensions(&picture.png);
        if !picture.png.starts_with(PNG) || size.is_none_or(|(w, h)| w == 0 || h == 0) {
            return Err(Error::Invalid("That is not a PNG picture".to_owned()));
        }
        if picture.png.len() > MAX_PNG {
            return Err(Error::Invalid("That picture is too big to keep".to_owned()));
        }
        let day = match picture.day.as_deref() {
            Some(day) if crate::dates::is_real_day(day) => day.to_owned(),
            Some(_) => return Err(Error::Invalid("A day is written YYYY-MM-DD".to_owned())),
            None => now.day(),
        };
        let project = match target {
            Target::Inbox => None,
            Target::Project(name) => Some(self.project_for(name)?),
            Target::Page { .. } => {
                return Err(Error::Invalid(
                    "A picture of an area is kept as a card, not in a page".to_owned(),
                ));
            }
        };
        let meta = NewAsset {
            source: Some(if actor.is_agent() {
                AssetSource::Agent
            } else {
                AssetSource::File
            }),
            ..NewAsset::default()
        };
        // Named after the site and the day: a page's title can be any length and any script.
        let name = format!("{} {day}.png", checked.site.replace('.', "-"));
        let ready = prepare(actor, &name, &picture.png, &meta)?;
        self.apply(actor, "capture_picture", false, now.millis, |vault| {
            self.capture_card(
                vault,
                &checked,
                project,
                None,
                &day,
                &mut |vault, path, undo, paths| {
                    let kept = keep(vault, &ready, now, &mut |_, _| Ok(()))?;
                    undo.append(kept.undo);
                    paths.extend(kept.paths);
                    Ok(format!(
                        "![Part of {}]({})\n\n{}",
                        plain(&checked.title),
                        relative(path, &kept.added.path),
                        source_line("Picture", &checked, &day)
                    ))
                },
                now,
            )
        })
    }
}
