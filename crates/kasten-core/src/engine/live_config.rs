//! `.kasten/config.yaml` kept current while the engine runs: the app, the CLI
//! and a long-running MCP server all read it through `Kasten::config()`, which
//! looks at the file's size and modification time (one stat, at most every
//! 100 ms) and reads it again when either changed. A file that no longer
//! parses, or that turned empty or went, leaves the last good config in force
//! and shows as a health issue until it is fixed, so guardrails that were
//! tightened never fall back to the defaults. (For one look an empty file is
//! not even that: an editor may be between truncating and writing.)
//!
//! What the file held when it last read is kept in the cache. A vault whose
//! file does not read when it is opened opens all the same, with those
//! settings, or the last ones history holds that read. A change made in the
//! app is then written to a new file, and the damaged one stays beside it.

use std::path::Path;
use std::time::{Duration, Instant, SystemTime};

use super::Kasten;
use crate::config::{CONFIG_PATH, Config, FORMAT};
use crate::config_keys::{AgentMode, AgentsConfig};
use crate::error::{Error, Result};
use crate::history::History;

/// The least time between two looks at the file.
const LOOK_EVERY: Duration = Duration::from_millis(100);

/// What a look at the file saw: its size and when it was last written;
/// none when it is not there.
type Stamp = Option<(u64, SystemTime)>;

fn stamp_of(root: &Path) -> Stamp {
    let meta = std::fs::metadata(root.join(CONFIG_PATH)).ok()?;
    Some((meta.len(), meta.modified().ok()?))
}

/// Where the file as it last read is kept, on this computer.
const LAST_GOOD: &str = ".kasten/cache/config-last-good.yaml";

/// Keeps what the file holds, which just read well. Best effort: without it
/// the settings in history are the next best.
fn keep_last_good(root: &Path) {
    let kept = root.join(LAST_GOOD);
    if let Ok(bytes) = std::fs::read(root.join(CONFIG_PATH))
        && !bytes.trim_ascii().is_empty()
        && std::fs::read(&kept).ok().as_ref() != Some(&bytes)
    {
        let _ = crate::atomic::write_atomic(&kept, &bytes);
    }
}

/// The settings `bytes` hold, when there are any and this version knows them.
fn settings_in(bytes: &[u8]) -> Option<Config> {
    let config = Config::parse(bytes).ok()?;
    (config.format <= FORMAT && !bytes.trim_ascii().is_empty()).then_some(config)
}

fn last_good(root: &Path) -> Option<Config> {
    settings_in(&std::fs::read(root.join(LAST_GOOD)).ok()?)
}

/// The last settings in history that read, for a vault whose cache has none.
/// They are kept in the cache then, and so is that there were none (as an
/// empty file): history is searched once, however long it is.
fn from_history(root: &Path, history: &History) -> Option<Config> {
    let kept = root.join(LAST_GOOD);
    if kept.exists() {
        return None;
    }
    let versions = history.log(Some(CONFIG_PATH), VERSIONS).ok()?;
    let found = versions.iter().find_map(|commit| {
        let bytes = history.blob_at(&commit.id, CONFIG_PATH).ok()??;
        settings_in(&bytes).map(|config| (config, bytes))
    });
    let (config, bytes) = found.unzip();
    let _ = crate::atomic::write_atomic(&kept, &bytes.unwrap_or_default());
    config
}

const GONE: &str = "is gone";

fn damaged(how: &str) -> Error {
    Error::Invalid(format!("{CONFIG_PATH} {how}"))
}

/// Why the vault has settings no more, when it opens without the file and
/// the cache knows of none, but its history does.
pub(super) fn went_missing(root: &Path, history: Option<&History>) -> Option<Error> {
    (blank(root) == Some(GONE) && from_history(root, history?).is_some()).then(|| damaged(GONE))
}

/// How the file is there without settings in it, if it is.
fn blank(root: &Path) -> Option<&'static str> {
    match std::fs::read(root.join(CONFIG_PATH)) {
        Ok(bytes) if bytes.trim_ascii().is_empty() => Some("is empty"),
        Err(err) if err.kind() == std::io::ErrorKind::NotFound => Some(GONE),
        _ => None,
    }
}

/// The settings, which `load` reads from the file. A file that is empty, or
/// that held some and is gone, is a damaged one, not one that asks for the
/// defaults: nothing of KastenFlow's writes an empty one.
pub(super) fn read(root: &Path, load: impl Fn(&Path) -> Result<Config>) -> Result<Config> {
    let config = load(root)?;
    match blank(root) {
        Some(how) if how != GONE || last_good(root).is_some() => {
            return Err(damaged(how));
        }
        None if config.format <= FORMAT => keep_last_good(root),
        _ => {}
    }
    Ok(config)
}

/// How many of the file's versions in history are looked at for one that reads.
const VERSIONS: usize = 50;

/// The settings to open a vault with when its config file does not read, and
/// `why` it does not. They are the last ones that did read, from the cache or
/// else from history. Without those they are the usual ones, but agents ask
/// before every change: they may have been held to that before.
pub(super) fn without_the_file(
    root: &Path,
    history: Option<&History>,
    why: &Error,
) -> (Config, ConfigWatch) {
    let before = last_good(root).or_else(|| from_history(root, history?));
    let (config, meanwhile) = match before {
        Some(config) => (config, FROM_BEFORE),
        None => {
            let agents = AgentsConfig {
                mode: Some(AgentMode::Review),
                ..AgentsConfig::default()
            };
            let config = Config {
                agents: Some(agents),
                ..Config::default()
            };
            (config, USUAL)
        }
    };
    let mut watch = ConfigWatch::new(root);
    watch.does_not_read(root, why, meanwhile);
    (config, watch)
}

/// Which settings are in force while the file does not read.
const FROM_BEFORE: &str = "The settings from before stay in force until the file is fixed";
const USUAL: &str =
    "Until the file is fixed the usual settings are in force, and agents ask before every change";

/// Why the file on disk is not in force, in full and for a short message.
struct Problem {
    full: String,
    short: String,
}

/// The engine's memory of the config file.
pub(super) struct ConfigWatch {
    seen: Stamp,
    looked: Instant,
    /// Why the file on disk is not in force, if it is not.
    problem: Option<Problem>,
    /// Where a file that did not read is kept since a new one was written.
    kept: Option<String>,
    /// Counts the times the config in force changed because the file did.
    generation: u64,
    /// The last look found the file empty or gone, where it had content
    /// before; the next look decides.
    doubtful: bool,
}

impl ConfigWatch {
    pub(super) fn new(root: &Path) -> ConfigWatch {
        ConfigWatch {
            seen: stamp_of(root),
            looked: Instant::now(),
            problem: None,
            kept: None,
            generation: 0,
            doubtful: false,
        }
    }

    /// Notes `why` the file does not read, and what is in force `meanwhile`.
    fn does_not_read(&mut self, root: &Path, why: &Error, meanwhile: &str) {
        let how = blank(root).unwrap_or("could not be read");
        self.problem = Some(Problem {
            full: format!("{why}. {meanwhile}"),
            short: format!("The vault's settings file, {CONFIG_PATH}, {how}. {meanwhile}"),
        });
        // One that was only locked may read at the next look, though nothing
        // about it changes.
        if matches!(why, Error::Io(_)) {
            self.seen = None;
        }
    }
}

impl Kasten {
    /// The vault's config as it is now: what `.kasten/config.yaml` says,
    /// read again when it changed on disk since the last look.
    pub fn config(&self) -> Config {
        self.look_at_config_file();
        self.config
            .read()
            .unwrap_or_else(|p| p.into_inner())
            .clone()
    }

    /// Why the config file on disk is not in force (it does not parse, or
    /// is from a newer version), or none when it is.
    pub fn config_problem(&self) -> Option<String> {
        self.look_at_config_file();
        self.watch().problem.as_ref().map(|p| p.full.clone())
    }

    /// Why the settings file is not in force, for as long as it is not, in a
    /// short sentence without its full stop.
    pub(super) fn settings_trouble(&self) -> Option<String> {
        self.look_at_config_file();
        self.watch().problem.as_ref().map(|p| p.short.clone())
    }

    /// What to tell the person about the settings file: why it is not in
    /// force, or where a damaged one is kept.
    pub(super) fn config_notice(&self) -> Option<String> {
        self.look_at_config_file();
        let watch = self.watch();
        match (&watch.problem, &watch.kept) {
            (Some(problem), _) => Some(problem.short.clone()),
            (None, Some(kept)) => Some(format!(
                "The vault's settings file could not be read, so a new one was written. The old one is kept as {kept}"
            )),
            (None, None) => None,
        }
    }

    /// The config to change and write back, for a caller that holds the write
    /// lock: what the file says now, since another program may have changed it,
    /// or the one in force when the file is damaged.
    pub(super) fn config_to_change(&self) -> Result<Config> {
        match read(self.vault.root(), Config::load) {
            Err(Error::Invalid(_)) => Ok(self.config()),
            read => read,
        }
    }

    /// Writes `config`, for a caller that holds the write lock, and gives the
    /// vault paths written: the file, and the copy of a damaged one.
    pub(super) fn write_config(&self, config: &Config) -> Result<Vec<String>> {
        let kept = config.save(self.vault.root())?;
        let mut paths = vec![CONFIG_PATH.to_owned()];
        if let Some(copy) = kept {
            self.watch().kept = Some(copy.clone());
            paths.push(copy);
        }
        Ok(paths)
    }

    /// Writes the settings in force to the file again, when it is damaged,
    /// empty or gone. What a damaged one held is kept beside it.
    pub fn write_settings_again(&self) -> Result<()> {
        self.update_config(|_| Ok(()))
    }

    /// How many times the config in force has changed because the file
    /// did. A server that offers tools by the config (plugins) compares it
    /// with the number it saw to know when to tell its client the list
    /// changed.
    pub fn config_generation(&self) -> u64 {
        self.look_at_config_file();
        self.watch().generation
    }

    fn watch(&self) -> std::sync::MutexGuard<'_, ConfigWatch> {
        self.config_watch.lock().unwrap_or_else(|p| p.into_inner())
    }

    fn look_at_config_file(&self) {
        let mut watch = self.watch();
        if watch.looked.elapsed() < LOOK_EVERY {
            return;
        }
        watch.looked = Instant::now();
        let now = stamp_of(self.vault.root());
        if now == watch.seen && !watch.doubtful {
            return;
        }
        // A file that turns empty or vanishes may be an editor between
        // truncating and writing: only one still empty at the next look is
        // said to be damaged.
        let empty = !matches!(now, Some((len, _)) if len > 0);
        let was_empty = !matches!(watch.seen, Some((len, _)) if len > 0);
        if empty && !was_empty && !watch.doubtful {
            watch.seen = now;
            watch.doubtful = true;
            return;
        }
        watch.doubtful = false;
        watch.seen = now;
        match read(self.vault.root(), Config::look) {
            Ok(config) if config.format > FORMAT => {
                let words = format!(
                    "{CONFIG_PATH} was made by a newer version of KastenFlow (format {}), so the settings from before stay in force",
                    config.format
                );
                watch.problem = Some(Problem {
                    full: words.clone(),
                    short: words,
                });
            }
            Ok(config) => {
                watch.problem = None;
                let mut held = self.config.write().unwrap_or_else(|p| p.into_inner());
                if *held != config {
                    *held = config;
                    watch.generation += 1;
                }
            }
            Err(err) => {
                watch.does_not_read(self.vault.root(), &err, FROM_BEFORE);
            }
        }
    }

    /// The file was just written by this engine: its new stamp is not a
    /// change made elsewhere.
    pub(super) fn config_saved(&self) {
        keep_last_good(self.vault.root());
        let mut watch = self.watch();
        watch.seen = stamp_of(self.vault.root());
        watch.looked = Instant::now();
        watch.problem = None;
        watch.doubtful = false;
        watch.generation += 1;
        drop(watch);
        // The push delay and interval may have changed.
        self.wake_workers();
    }
}
