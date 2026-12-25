//! `.kasten/config.yaml` kept current while the engine runs: the app, the CLI
//! and a long-running MCP server all read it through `Kasten::config()`, which
//! looks at the file's size and modification time (one stat, at most every
//! 100 ms) and reads it again when either changed. A file that no longer
//! parses leaves the last good config in force and shows as a health issue
//! until it is fixed; one that turns empty or vanishes does the same for one
//! look (an editor may be between truncating and writing), and is then said to
//! be so: an empty file is what a program that stopped while writing it leaves,
//! and must not give agents more room than they had. To go back to the usual
//! settings, a person takes the keys out and leaves a line in the file.
//!
//! What the file held when it last read is kept in the cache. A vault whose
//! file does not read when it is opened, or is empty, or is gone where there
//! were settings before, opens all the same, with those, or the last ones
//! history holds. A change made in the app is then written to a new file, and a
//! damaged one stays beside it.

use std::path::Path;
use std::time::{Duration, Instant, SystemTime};

use super::{Kasten, held_agents};
use crate::config::{CONFIG_PATH, Config, FORMAT, is_blank};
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
        && !is_blank(&bytes)
        && std::fs::read(&kept).ok().as_ref() != Some(&bytes)
    {
        let _ = crate::atomic::write_atomic(&kept, &bytes);
    }
}

fn last_good(root: &Path) -> Option<Config> {
    let bytes = std::fs::read(root.join(LAST_GOOD)).ok()?;
    Config::parse(&bytes).ok().filter(|c| c.format <= FORMAT)
}

/// How many of the file's versions in history are looked at for one that reads.
const VERSIONS: usize = 50;

/// Whether the last change to the file in history is an undo that left nothing
/// in it: then the usual settings are what the person wants.
fn undone_away(history: &History) -> bool {
    let Ok(last) = history.log(Some(CONFIG_PATH), 1) else {
        return false;
    };
    last.first().is_some_and(|commit| {
        commit.undoes.is_some()
            && history
                .blob_at(&commit.id, CONFIG_PATH)
                .is_ok_and(|bytes| bytes.as_deref().is_none_or(is_blank))
    })
}

/// The last settings that read and say something: those of this computer's
/// cache, or else of history. That history has none is kept in the cache too,
/// as an empty file: it is searched once, however long it is.
fn from_before(root: &Path, history: Option<&History>) -> Option<Config> {
    let kept = root.join(LAST_GOOD);
    if std::fs::read(&kept).is_ok_and(|bytes| is_blank(&bytes)) {
        return None;
    }
    last_good(root).or_else(|| {
        let found = from_history(history?);
        if found.is_none() && !kept.exists() {
            let _ = crate::atomic::write_atomic(&kept, b"");
        }
        found
    })
}

fn from_history(history: &History) -> Option<Config> {
    let versions = history.log(Some(CONFIG_PATH), VERSIONS).ok()?;
    versions.iter().find_map(|commit| {
        let bytes = history.blob_at(&commit.id, CONFIG_PATH).ok()??;
        let config =
            Config::parse(Some(bytes).filter(|bytes| !is_blank(bytes))?.as_slice()).ok()?;
        (config.format <= FORMAT).then_some(config)
    })
}

/// Why the config file is not to be taken at its word when it is empty or
/// gone; None when it holds something.
fn says_nothing(root: &Path) -> Option<&'static str> {
    match crate::in_use::read_if_there(&root.join(CONFIG_PATH)) {
        Ok(None) => Some(GONE),
        Ok(Some(bytes)) if is_blank(&bytes) => Some(EMPTY),
        _ => None,
    }
}

const GONE: &str = "is gone";
const EMPTY: &str = "is empty";

/// The settings a vault opens with, and what is remembered of their file. One
/// that is empty, or that held settings and is gone, counts as damaged, unless
/// a person's undo took them away: nothing of KastenFlow's writes an empty one.
/// In force are then the last settings that did read. Without those they are
/// the usual ones, but agents ask before every change: they may have been held
/// to that before.
pub(super) fn at_opening(
    root: &Path,
    history: Option<&History>,
    read: Result<Config>,
) -> (Config, ConfigWatch) {
    let mut watch = ConfigWatch::new(root);
    let why = match read {
        Err(why) => Some(why),
        Ok(config) => {
            let what = says_nothing(root).filter(|_| !history.is_some_and(undone_away));
            let before = what.and_then(|_| from_before(root, history));
            match (what, before) {
                (Some(what), Some(before)) if before != config => {
                    watch.says_nothing(what, FROM_BEFORE);
                    return (before, watch);
                }
                (Some(EMPTY), None) => None,
                _ => {
                    keep_last_good(root);
                    return (config, watch);
                }
            }
        }
    };
    let before = why.as_ref().and_then(|_| {
        let undone = history.is_some_and(undone_away);
        (!undone).then(|| from_before(root, history)).flatten()
    });
    let (config, meanwhile) = before.map_or_else(
        || (usual_but_asking(), USUAL),
        |config| (config, FROM_BEFORE),
    );
    // What is hidden from AI is known to be lost when the file names some of it
    // and no earlier settings are there to say what.
    watch.hiding_lost = meanwhile == USUAL
        && std::fs::read(root.join(CONFIG_PATH))
            .is_ok_and(|bytes| String::from_utf8_lossy(&bytes).contains("hidden:"));
    match why {
        Some(why) => watch.does_not_read(&why, meanwhile),
        None => watch.says_nothing(EMPTY, meanwhile),
    }
    (config, watch)
}

fn usual_but_asking() -> Config {
    Config {
        agents: Some(AgentsConfig {
            mode: Some(AgentMode::Review),
            ..AgentsConfig::default()
        }),
        ..Config::default()
    }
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
    /// When the agent settings that wait were last seen to change.
    held_seen: Option<SystemTime>,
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
    /// The file does not read, no earlier one is known, and it says that
    /// something is hidden from AI: nobody can tell what.
    hiding_lost: bool,
}

impl ConfigWatch {
    pub(super) fn new(root: &Path) -> ConfigWatch {
        ConfigWatch {
            seen: stamp_of(root),
            held_seen: held_agents::stamp(),
            looked: Instant::now(),
            problem: None,
            kept: None,
            generation: 0,
            doubtful: false,
            hiding_lost: false,
        }
    }

    /// Notes `why` the file does not read, and what is in force `meanwhile`.
    fn does_not_read(&mut self, why: &Error, meanwhile: &str) {
        self.problem = Some(Problem {
            full: format!("{why}. {meanwhile}"),
            short: format!(
                "The vault's settings file, {CONFIG_PATH}, could not be read. {meanwhile}"
            ),
        });
        // One that was only locked may read at the next look, though nothing
        // about it changes.
        if matches!(why, Error::Io(_)) {
            self.seen = None;
        }
    }

    /// Notes that the file `is empty` or `is gone`, and what is in force
    /// `meanwhile`.
    fn says_nothing(&mut self, what: &str, meanwhile: &str) {
        self.problem = Some(Problem {
            full: format!("{CONFIG_PATH} {what}. {meanwhile}"),
            short: format!("The vault's settings file, {CONFIG_PATH}, {what}. {meanwhile}"),
        });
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

    /// Whether what is hidden from AI cannot be told, the file being damaged.
    pub(super) fn hiding_lost(&self) -> bool {
        self.look_at_config_file();
        let watch = self.watch();
        watch.hiding_lost && watch.problem.is_some()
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
                "The vault's settings file could not be changed in place, so a new one was written. The old one is kept as {kept}"
            )),
            (None, None) => None,
        }
    }

    /// The config to change and write back, for a caller that holds the write
    /// lock: what the file says now, since another program may have changed it,
    /// or the one in force when the file is damaged, empty or gone.
    pub(super) fn config_to_change(&self) -> Result<Config> {
        if says_nothing(self.vault.root()).is_some() {
            return Ok(self.config());
        }
        match Config::load(self.vault.root()) {
            Err(Error::Invalid(_)) => Ok(self.config()),
            read => read.map(|file| held_agents::in_force(self.vault.root(), file)),
        }
    }

    /// Writes `config`, for a caller that holds the write lock, and gives the
    /// vault paths written: the file, and the copy of a damaged one.
    pub(super) fn write_config(&self, config: &Config) -> Result<Vec<String>> {
        let (config, answered) = held_agents::for_file(self.vault.root(), config.clone());
        let kept = config.save(self.vault.root())?;
        if answered {
            held_agents::answered(self.vault.root())?;
        }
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
        let held = held_agents::stamp();
        if now == watch.seen && held == watch.held_seen && !watch.doubtful {
            return;
        }
        watch.held_seen = held;
        // A file that turns empty or vanishes may be an editor between
        // truncating and writing: the config before stays in force for one
        // look, and one still empty at the next is said to be damaged.
        let empty = !matches!(now, Some((len, _)) if len > 0);
        let was_empty = !matches!(watch.seen, Some((len, _)) if len > 0);
        if empty && !was_empty && !watch.doubtful {
            watch.seen = now;
            watch.doubtful = true;
            return;
        }
        watch.doubtful = false;
        watch.seen = now;
        if empty && self.keeps_settings_without(&mut watch) {
            return;
        }
        match Config::look(self.vault.root()) {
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
                keep_last_good(self.vault.root());
                let config = held_agents::in_force(self.vault.root(), config);
                watch.problem = None;
                let mut held = self.config.write().unwrap_or_else(|p| p.into_inner());
                if *held != config {
                    *held = config;
                    watch.generation += 1;
                }
            }
            Err(err) => {
                watch.does_not_read(&err, FROM_BEFORE);
            }
        }
    }

    /// The file is empty or gone: whether the settings in force stay, which is
    /// so unless they are the usual ones or a person's undo took the file away.
    fn keeps_settings_without(&self, watch: &mut ConfigWatch) -> bool {
        let Some(what) = says_nothing(self.vault.root()) else {
            return false;
        };
        let held = self.config.read().unwrap_or_else(|p| p.into_inner());
        let undone = self.history.get().is_some_and(undone_away);
        if undone || *held == Config::default() {
            return false;
        }
        watch.says_nothing(what, FROM_BEFORE);
        true
    }

    /// An undo wrote the settings file: what it says now is in force, also
    /// when that is nothing.
    pub(super) fn config_from_file(&self) {
        if let Ok(config) = Config::load(self.vault.root()) {
            let config = held_agents::in_force(self.vault.root(), config);
            *self.config.write().unwrap_or_else(|p| p.into_inner()) = config;
            self.config_saved();
        }
    }

    /// The file was just written by this engine: its new stamp is not a
    /// change made elsewhere.
    pub(super) fn config_saved(&self) {
        keep_last_good(self.vault.root());
        let mut watch = self.watch();
        watch.seen = stamp_of(self.vault.root());
        watch.held_seen = held_agents::stamp();
        watch.looked = Instant::now();
        watch.problem = None;
        watch.doubtful = false;
        watch.generation += 1;
        drop(watch);
        // The push delay and interval may have changed.
        self.wake_workers();
    }
}
