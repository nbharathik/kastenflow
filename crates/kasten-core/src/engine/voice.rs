//! A talk with the person's voice: one sound file for each slide, below
//! `assets/voice/<deck>/`, and one small file that says which is which, how
//! long each is and when the clicks came. A new take for a slide takes the
//! place of the one before, which stays in the history. Each change is one
//! commit. The deck's own file says nothing of it, so a deck without its
//! sounds is still whole.

use std::collections::BTreeMap;
use std::fs;

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

use super::{Change, Kasten, MAX_ASSET_BYTES};
use crate::atomic::{create_atomic, write_atomic};
use crate::error::{Error, Result};
use crate::history::{Actor, History};
use crate::time::Instant;
use crate::vault::Vault;

const FOLDER: &str = "assets/voice";
const LIST: &str = "voice.json";
/// The kinds of sound a window can record or play.
const KINDS: [&str; 7] = ["webm", "ogg", "m4a", "mp4", "mp3", "wav", "aac"];
const MOST_CLICKS: usize = 500;

/// What was said on one slide.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VoiceTake {
    /// The sound's name, beside the list.
    pub file: String,
    /// How long it is, in milliseconds.
    #[serde(default)]
    pub ms: u64,
    /// When the clicks came, in milliseconds from its start.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub clicks: Vec<u64>,
    /// What a newer version wrote, kept as it was.
    #[serde(flatten)]
    pub extra: Map<String, Value>,
}

/// The sounds of one deck, by the id of their slide.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Voice {
    pub slides: BTreeMap<String, VoiceTake>,
    #[serde(flatten)]
    pub extra: Map<String, Value>,
}

/// An id is a name for a file, and nothing else.
fn name<'a>(id: &'a str, of: &str) -> Result<&'a str> {
    let plain = !id.is_empty()
        && id.len() <= 80
        && id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_'));
    if plain {
        Ok(id)
    } else {
        Err(Error::Invalid(format!("That is not the id of a {of}")))
    }
}

fn read(vault: &Vault, deck: &str) -> Result<Voice> {
    let path = format!("{FOLDER}/{}/{LIST}", name(deck, "deck")?);
    match fs::read_to_string(vault.file_of(&path, &[".json"])?) {
        // One that cannot be read is said, never written over.
        Ok(text) => serde_json::from_str(&text)
            .map_err(|_| Error::Invalid(format!("{path} cannot be read"))),
        Err(err) if err.kind() == std::io::ErrorKind::NotFound => Ok(Voice::default()),
        Err(err) => Err(err.into()),
    }
}

fn put(vault: &Vault, path: &str, ext: &str, bytes: &[u8]) -> Result<()> {
    let file = vault.file_of(path, &[ext])?;
    if fs::symlink_metadata(&file).is_ok() {
        write_atomic(&file, bytes)?;
    } else {
        create_atomic(&file, bytes)?;
    }
    Ok(())
}

fn write_list(vault: &Vault, deck: &str, voice: &Voice) -> Result<String> {
    let path = format!("{FOLDER}/{deck}/{LIST}");
    let mut text =
        serde_json::to_string_pretty(voice).map_err(|e| Error::Invalid(e.to_string()))?;
    text.push('\n');
    put(vault, &path, ".json", text.as_bytes())?;
    Ok(path)
}

/// The sound `take` names, taken off the disk when history holds these very
/// bytes. One it does not hold stays beside the list, named by nothing.
fn drop_sound(
    vault: &Vault,
    history: Option<&History>,
    deck: &str,
    take: &VoiceTake,
) -> Result<Option<String>> {
    let path = format!("{FOLDER}/{deck}/{}", take.file);
    let ext = take.file.rsplit_once('.').map_or("", |(_, ext)| ext);
    if !KINDS.contains(&ext) {
        return Ok(None);
    }
    let file = vault.file_of(&path, &[&format!(".{ext}")])?;
    let held = match history {
        Some(history) => history.blob_at("HEAD", &path)?,
        None => None,
    };
    if held.is_none() || held != fs::read(&file).ok() {
        return Ok(None);
    }
    match fs::remove_file(&file) {
        Ok(()) => Ok(Some(path)),
        Err(err) if err.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(err) => Err(err.into()),
    }
}

impl Kasten {
    /// What was said on the slides of the deck with this id.
    pub fn voice(&self, deck: &str) -> Result<Voice> {
        read(&self.vault, deck)
    }

    /// The bytes of what was said on one slide.
    pub fn voice_sound(&self, deck: &str, slide: &str) -> Result<Vec<u8>> {
        let voice = read(&self.vault, deck)?;
        let take = voice
            .slides
            .get(slide)
            .ok_or_else(|| Error::NotFound("the sound of that slide".to_owned()))?;
        let ext = take.file.rsplit_once('.').map_or("", |(_, ext)| ext);
        if !KINDS.contains(&ext) {
            return Err(Error::InvalidPath(take.file.clone()));
        }
        let path = format!("{FOLDER}/{deck}/{}", take.file);
        let file = self.vault.file_of(&path, &[&format!(".{ext}")])?;
        match fs::metadata(&file) {
            Ok(meta) if meta.len() <= MAX_ASSET_BYTES as u64 => Ok(fs::read(&file)?),
            Ok(_) => Err(Error::Invalid(format!("{path} is too large to read"))),
            Err(err) if err.kind() == std::io::ErrorKind::NotFound => Err(Error::NotFound(path)),
            Err(err) => Err(err.into()),
        }
    }

    /// Keeps `bytes` as what was said on `slide`: `kind` is the sound's ending, `ms` its length.
    pub fn save_voice(
        &self,
        actor: &Actor,
        (deck, slide): (&str, &str),
        kind: &str,
        (ms, clicks): (u64, &[u64]),
        bytes: &[u8],
        now: Instant,
    ) -> Result<Voice> {
        let (deck, slide) = (name(deck, "deck")?, name(slide, "slide")?);
        let kind = kind.to_ascii_lowercase();
        if !KINDS.contains(&kind.as_str()) {
            return Err(Error::Invalid(format!(
                "A .{kind} file is not a sound that can be played here"
            )));
        }
        if bytes.is_empty() {
            return Err(Error::Invalid("The recording is empty".to_owned()));
        }
        if bytes.len() > MAX_ASSET_BYTES {
            return Err(Error::Invalid(format!(
                "What is said on one slide may be at most {} MB",
                MAX_ASSET_BYTES / 1024 / 1024
            )));
        }
        self.apply(actor, "save_voice", false, now.millis, |vault| {
            let mut voice = read(vault, deck)?;
            let file = format!("{slide}.{kind}");
            let path = format!("{FOLDER}/{deck}/{file}");
            let mut paths = vec![path.clone()];
            if let Some(before) = voice.slides.get(slide).filter(|t| t.file != file) {
                paths.extend(drop_sound(vault, self.history.get(), deck, before)?);
            }
            put(vault, &path, &format!(".{kind}"), bytes)?;
            let take = VoiceTake {
                file,
                ms,
                clicks: clicks.iter().copied().take(MOST_CLICKS).collect(),
                extra: Map::new(),
            };
            voice.slides.insert(slide.to_owned(), take);
            paths.push(write_list(vault, deck, &voice)?);
            Ok(Change {
                message: "voice: record a slide".to_owned(),
                paths,
                value: voice,
            })
        })
    }

    /// Takes away what was said on `slide`; it stays in the history.
    pub fn remove_voice(
        &self,
        actor: &Actor,
        deck: &str,
        slide: &str,
        now: Instant,
    ) -> Result<Voice> {
        let deck = name(deck, "deck")?;
        self.apply(actor, "remove_voice", false, now.millis, |vault| {
            let mut voice = read(vault, deck)?;
            let Some(take) = voice.slides.remove(slide) else {
                return Ok(Change {
                    message: String::new(),
                    paths: Vec::new(),
                    value: voice,
                });
            };
            let gone = drop_sound(vault, self.history.get(), deck, &take)?;
            let mut paths: Vec<String> = gone.into_iter().collect();
            paths.push(write_list(vault, deck, &voice)?);
            Ok(Change {
                message: "voice: remove a slide's recording".to_owned(),
                paths,
                value: voice,
            })
        })
    }
}
