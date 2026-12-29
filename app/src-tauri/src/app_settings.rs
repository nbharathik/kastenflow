//! The app's own settings, kept outside every vault in the OS's config
//! folder: which vault opens at start, the ones opened lately, the backup
//! remote and AI providers' addresses confirmed for each, and how the
//! window looked last. Nothing here reads or writes vault content.

use std::collections::{BTreeMap, BTreeSet};
use std::io;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

use crate::own_files;

const FILE: &str = "settings.json";
/// Vaults remembered in "Recent".
const MAX_RECENT: usize = 8;
/// The minutes before a to-do's hour that a reminder may come, and the usual.
pub const REMIND_BEFORE: [i64; 4] = [0, 5, 10, 30];
const USUAL_REMIND_BEFORE: i64 = 0;

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct AppSettings {
    /// The vault folder that opens at start.
    pub vault: Option<String>,
    /// Vaults opened lately, newest first.
    pub recent: Vec<String>,
    /// The backup remote confirmed on this computer, by vault folder. A
    /// vault's own config never chooses where its notes are pushed, since
    /// a vault someone shares could name any server.
    pub remotes: BTreeMap<String, String>,
    /// The AI providers' addresses confirmed on this computer, by vault
    /// folder: beside a provider's own API and this computer, chats and
    /// search by meaning send notes nowhere else.
    pub ai_origins: BTreeMap<String, BTreeSet<String>>,
    /// The page was dark when last seen, so the next start's first frame
    /// is too; unknown until the page says.
    pub dark: Option<bool>,
    /// The GitHub account signed in with, to show; its token is in the
    /// keychain.
    pub github_login: Option<String>,
    /// The folder backup files go to, by vault folder: one a sync client
    /// or a disk keeps, confirmed on this computer.
    pub backup_folders: BTreeMap<String, String>,
    /// The folder each vault was last opened in, by the vault's name on this
    /// computer (kept in its cache): how one whose folder was moved or renamed
    /// is known again.
    pub vault_folders: BTreeMap<String, String>,
    /// GitHub repositories (`owner/name`, lower case) the person said they
    /// want as a public backup; any other public one pauses pushing.
    pub public_ok: BTreeSet<String>,
    /// GitHub repositories that were public when last looked at, so a start
    /// without a connection keeps their backup paused.
    pub public_seen: BTreeSet<String>,
    /// Closing the window keeps Kasten running in the tray (the default)
    /// rather than quitting. macOS keeps it in the Dock either way.
    pub keep_running: Option<bool>,
    /// The person has been told once that Kasten keeps running.
    pub told_keep_running: bool,
    /// The quick capture shortcut, when changed from the default.
    pub capture_shortcut: Option<String>,
    /// System notifications while Kasten is in the background (default on).
    pub notifications: Option<bool>,
    /// Reminders of to-dos with an hour (default off); none until the person
    /// was asked once and said yes or no.
    pub reminders: Option<bool>,
    /// How many minutes before its hour a to-do is said, when changed.
    pub remind_before: Option<i64>,
    /// A reminder may show the to-do's own words (default off).
    pub remind_names: Option<bool>,
    /// The browser tab is on (default off): a web page of its own inside
    /// Kasten, which is why it waits for the person to turn it on.
    pub browser: Option<bool>,
    /// The door for the browser extension is open (default off): a small
    /// server on this computer's own address, only while Kasten runs.
    pub extension: Option<bool>,
    /// The port that door listens on, when changed from the default.
    pub extension_port: Option<u16>,
    /// The terminal is on (the default): the person's own agents and shell on the vault.
    pub terminal: Option<bool>,
    /// The vaults the person let agents work in from the terminal, by folder,
    /// with the version of the terms they said yes to (`terminal::agree`).
    pub terminal_agreed: BTreeMap<String, u32>,
    /// For those vaults, a hash of what they started for agents themselves when the person said yes.
    pub terminal_programs: BTreeMap<String, String>,
}

/// The settings of a damaged file that still read, each on its own: one bad
/// value must not cost the vault that was open or the backup's address.
fn what_reads(bytes: &[u8]) -> AppSettings {
    let Ok(Value::Object(all)) = serde_json::from_slice(bytes) else {
        return AppSettings::default();
    };
    let reads = |settings: Map<String, Value>| {
        serde_json::from_value::<AppSettings>(Value::Object(settings)).ok()
    };
    let good = all
        .into_iter()
        .filter(|(key, value)| reads(Map::from_iter([(key.clone(), value.clone())])).is_some())
        .collect();
    reads(good).unwrap_or_default()
}

/// What a folder is to the vault whose name it holds.
#[derive(Debug, PartialEq, Eq)]
pub enum Whereabouts {
    /// Its own folder, or one with nothing to ask about.
    Settled,
    /// The vault was in this folder before, and its backup is set for that.
    Moved(String),
    /// A copy: the vault of that name is still where it was.
    Copy,
}

impl AppSettings {
    /// The settings in `dir`, or the defaults when there are none or they
    /// cannot be read.
    pub fn load(dir: &Path) -> AppSettings {
        own_files::load_or(&dir.join(FILE), what_reads)
    }

    /// Writes the settings to `dir`, replacing the file in one step, and
    /// flushed to disk first: a power cut leaves the old settings or the
    /// new ones, never an empty file.
    pub fn save(&self, dir: &Path) -> io::Result<()> {
        own_files::save(&dir.join(FILE), self)
    }

    /// Changes the settings in `dir` and writes them if anything changed. An
    /// error, and nothing written, when they cannot be read now.
    /// One change at a time, so two at once cannot lose either.
    pub fn update<T>(dir: &Path, change: impl FnOnce(&mut AppSettings) -> T) -> io::Result<T> {
        static ONE_AT_A_TIME: Mutex<()> = Mutex::new(());
        let _held = ONE_AT_A_TIME.lock().unwrap_or_else(|e| e.into_inner());
        let before = own_files::to_change_or(&dir.join(FILE), what_reads)?;
        let mut after = before.clone();
        let out = change(&mut after);
        if after != before {
            after.save(dir)?;
        }
        Ok(out)
    }

    /// Makes `vault` the one to open, first among the recent ones. One folder
    /// is there once, also when it was chosen with a slash at its end before.
    pub fn choose(&mut self, vault: &str) {
        let same = |other: &String| {
            Path::new(other)
                .components()
                .eq(Path::new(vault).components())
        };
        self.vault = Some(vault.to_owned());
        self.recent.retain(|v| !same(v));
        self.recent.insert(0, vault.to_owned());
        self.recent.truncate(MAX_RECENT);
    }

    /// The remote confirmed for the vault in `folder`, if any.
    pub fn confirmed_remote(&self, folder: &str) -> Option<&str> {
        self.remotes.get(folder).map(String::as_str)
    }

    /// The AI providers' addresses confirmed for the vault in `folder`.
    pub fn confirmed_origins(&self, folder: &str) -> BTreeSet<String> {
        self.ai_origins.get(folder).cloned().unwrap_or_default()
    }

    /// Confirms an AI provider's address for the vault in `folder`.
    pub fn confirm_origin(&mut self, folder: &str, origin: &str) {
        self.ai_origins
            .entry(folder.to_owned())
            .or_default()
            .insert(origin.to_owned());
    }

    pub fn keeps_running(&self) -> bool {
        self.keep_running.unwrap_or(true)
    }

    pub fn notifies(&self) -> bool {
        self.notifications.unwrap_or(true)
    }

    /// Whether to-dos with an hour are said: asked for, and notices not off.
    pub fn reminds(&self) -> bool {
        self.reminders.unwrap_or(false) && self.notifies()
    }

    /// How many minutes before its hour a to-do is said.
    pub fn reminds_before(&self) -> i64 {
        self.remind_before
            .filter(|minutes| REMIND_BEFORE.contains(minutes))
            .unwrap_or(USUAL_REMIND_BEFORE)
    }

    /// Whether a reminder may name its to-do: off until the person allows it.
    pub fn names_todos(&self) -> bool {
        self.remind_names.unwrap_or(false)
    }

    /// Whether the browser tab may open: off until the person turns it on.
    pub fn browser_on(&self) -> bool {
        self.browser.unwrap_or(false)
    }

    /// Whether the browser extension may reach Kasten: off until turned on.
    pub fn extension_on(&self) -> bool {
        self.extension.unwrap_or(false)
    }

    /// Whether the terminal may open: on until the person turns it off.
    pub fn terminal_on(&self) -> bool {
        self.terminal.unwrap_or(true)
    }

    /// The port the extension's door listens on.
    pub fn extension_port(&self) -> u16 {
        self.extension_port
            .unwrap_or(crate::extension::DEFAULT_PORT)
    }

    /// The backup kept for the vault in `folder` on this computer: where its
    /// backup files go, and the confirmed remote.
    fn backup_of(&self, folder: &str) -> (Option<&String>, Option<&String>) {
        (self.backup_folders.get(folder), self.remotes.get(folder))
    }

    /// What the folder `here` is to the vault named `id`; `still_there` says
    /// whether a folder holds a vault of that name now.
    pub fn whereabouts(
        &self,
        id: &str,
        here: &str,
        still_there: impl Fn(&str) -> bool,
    ) -> Whereabouts {
        let before = match self.vault_folders.get(id) {
            None => return Whereabouts::Settled,
            Some(before) if before == here => return Whereabouts::Settled,
            Some(before) => before,
        };
        if still_there(before) {
            Whereabouts::Copy
        } else if self.backup_of(here) == (None, None) && self.backup_of(before) != (None, None) {
            Whereabouts::Moved(before.clone())
        } else {
            Whereabouts::Settled
        }
    }

    /// Goes on for the vault now in `here` with the backup it had in `before`.
    pub fn carry_backup(&mut self, before: &str, here: &str) {
        if let Some(folder) = self.backup_folders.get(before).cloned() {
            self.backup_folders.insert(here.to_owned(), folder);
        }
        if let Some(remote) = self.remotes.get(before).cloned() {
            self.remotes.insert(here.to_owned(), remote);
        }
    }

    /// Confirms `remote` for the vault in `folder`, or forgets it.
    pub fn confirm_remote(&mut self, folder: &str, remote: Option<&str>) {
        match remote {
            Some(url) => self.remotes.insert(folder.to_owned(), url.to_owned()),
            None => self.remotes.remove(folder),
        };
    }
}

/// Where a new vault goes by default: `Kasten` in the documents folder, or
/// in the home folder when a sync app copies the documents folder (OneDrive
/// often does on Windows, iCloud Drive on a Mac).
pub fn default_vault(documents: Option<PathBuf>, home: Option<PathBuf>) -> PathBuf {
    let synced = |dir: &&PathBuf| kasten_core::synced_by(dir, home.as_deref()).is_some();
    [&documents, &home]
        .into_iter()
        .flatten()
        .find(|dir| !synced(dir))
        .or(documents.as_ref())
        .or(home.as_ref())
        .cloned()
        .unwrap_or_else(|| PathBuf::from("."))
        .join("Kasten")
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn scratch(name: &str) -> PathBuf {
        let dir = std::env::temp_dir()
            .join(format!("kasten-app-settings-{}", std::process::id()))
            .join(name);
        let _ = fs::remove_dir_all(&dir);
        dir
    }

    #[test]
    fn remembers_the_chosen_vault_and_recent_ones() {
        let dir = scratch("remember");
        assert_eq!(AppSettings::load(&dir), AppSettings::default());
        let mut settings = AppSettings::default();
        settings.choose("/notes/a");
        settings.choose("/notes/b");
        settings.choose("/notes/a");
        settings.save(&dir).unwrap();
        let loaded = AppSettings::load(&dir);
        assert_eq!(loaded.vault.as_deref(), Some("/notes/a"));
        assert_eq!(loaded.recent, ["/notes/a", "/notes/b"]);
        for n in 0..20 {
            settings.choose(&format!("/notes/{n}"));
        }
        assert_eq!(settings.recent.len(), MAX_RECENT);
    }

    #[test]
    fn remembers_the_remote_confirmed_for_each_vault() {
        let dir = scratch("remotes");
        let mut settings = AppSettings::default();
        settings.confirm_remote("/notes/a", Some("git@example.com:a.git"));
        settings.confirm_remote("/notes/b", Some("https://example.com/b.git"));
        settings.confirm_remote("/notes/b", None);
        settings.save(&dir).unwrap();
        let loaded = AppSettings::load(&dir);
        assert_eq!(
            loaded.confirmed_remote("/notes/a"),
            Some("git@example.com:a.git")
        );
        assert_eq!(loaded.confirmed_remote("/notes/b"), None);
        // Settings saved before remotes were kept still load.
        fs::write(dir.join(FILE), r#"{"vault": "/notes/a", "recent": []}"#).unwrap();
        assert_eq!(AppSettings::load(&dir).vault.as_deref(), Some("/notes/a"));
    }

    #[test]
    fn a_vault_that_moved_is_known_and_a_copy_is_not_taken_for_it() {
        let mut settings = AppSettings::default();
        let gone = |_: &str| false;
        assert_eq!(
            settings.whereabouts("A", "/new", gone),
            Whereabouts::Settled
        );
        settings.vault_folders.insert("A".into(), "/old".into());
        assert_eq!(
            settings.whereabouts("A", "/old", gone),
            Whereabouts::Settled
        );
        // No backup was set, so there is nothing to ask.
        assert_eq!(
            settings.whereabouts("A", "/new", gone),
            Whereabouts::Settled
        );
        settings
            .backup_folders
            .insert("/old".into(), "/sync".into());
        settings.confirm_remote("/old", Some("git@example.com:a.git"));
        assert_eq!(
            settings.whereabouts("A", "/new", |_| true),
            Whereabouts::Copy
        );
        let moved = Whereabouts::Moved("/old".into());
        assert_eq!(settings.whereabouts("A", "/new", gone), moved);
        settings.carry_backup("/old", "/new");
        assert_eq!(settings.backup_folders["/new"], "/sync");
        assert_eq!(
            settings.confirmed_remote("/new"),
            Some("git@example.com:a.git")
        );
        assert_eq!(
            settings.whereabouts("A", "/new", gone),
            Whereabouts::Settled
        );
    }

    #[test]
    fn remembers_the_ai_addresses_confirmed_for_each_vault() {
        let dir = scratch("origins");
        let mut settings = AppSettings::default();
        settings.confirm_origin("/notes/a", "https://llm.example");
        settings.confirm_origin("/notes/a", "https://llm.example");
        settings.confirm_origin("/notes/b", "http://192.168.1.20:8000");
        settings.save(&dir).unwrap();
        let loaded = AppSettings::load(&dir);
        assert_eq!(
            loaded
                .confirmed_origins("/notes/a")
                .into_iter()
                .collect::<Vec<_>>(),
            ["https://llm.example"]
        );
        assert!(loaded.confirmed_origins("/notes/c").is_empty());
    }

    #[test]
    fn changes_are_written_only_when_something_changed() {
        let dir = scratch("update");
        AppSettings::update(&dir, |s| s.dark = Some(true)).unwrap();
        assert_eq!(AppSettings::load(&dir).dark, Some(true));
        let written = fs::metadata(dir.join(FILE)).unwrap().modified().unwrap();
        fs::remove_file(dir.join(FILE)).unwrap();
        // The same value again leaves the file alone: here, still gone.
        AppSettings::update(&dir, |s| s.dark = None).unwrap();
        assert!(!dir.join(FILE).exists());
        AppSettings::update(&dir, |s| s.choose("/notes/a")).unwrap();
        let loaded = AppSettings::load(&dir);
        assert_eq!(loaded.vault.as_deref(), Some("/notes/a"));
        assert!(fs::metadata(dir.join(FILE)).unwrap().modified().unwrap() >= written);
    }

    #[test]
    fn changes_made_at_once_are_all_kept() {
        let dir = scratch("together");
        let threads: Vec<_> = (0..8)
            .map(|n| {
                let dir = dir.clone();
                std::thread::spawn(move || {
                    AppSettings::update(&dir, |s| {
                        s.confirm_origin(&format!("/notes/{n}"), "https://llm.example")
                    })
                    .unwrap()
                })
            })
            .collect();
        for thread in threads {
            thread.join().unwrap();
        }
        assert_eq!(AppSettings::load(&dir).ai_origins.len(), 8);
    }

    #[test]
    fn the_browser_tab_is_off_until_it_is_turned_on() {
        let dir = scratch("browser");
        assert!(!AppSettings::load(&dir).browser_on());
        AppSettings::update(&dir, |s| s.browser = Some(true)).unwrap();
        assert!(AppSettings::load(&dir).browser_on());
        // Settings saved before the browser existed still load, with it off.
        fs::write(
            dir.join(FILE),
            r#"{"vault": "/notes/a", "keepRunning": false}"#,
        )
        .unwrap();
        assert!(!AppSettings::load(&dir).browser_on());
    }

    #[test]
    fn the_extension_door_is_shut_until_it_is_turned_on() {
        let dir = scratch("extension");
        let settings = AppSettings::load(&dir);
        assert!(!settings.extension_on());
        assert_eq!(settings.extension_port(), 7434);
        AppSettings::update(&dir, |s| {
            s.extension = Some(true);
            s.extension_port = Some(7500);
        })
        .unwrap();
        let settings = AppSettings::load(&dir);
        assert!(settings.extension_on());
        assert_eq!(settings.extension_port(), 7500);
        // Settings saved before the extension existed still load, with it off.
        fs::write(dir.join(FILE), r#"{"vault": "/notes/a", "browser": true}"#).unwrap();
        let older = AppSettings::load(&dir);
        assert!(!older.extension_on());
        assert_eq!(older.extension_port(), 7434);
    }

    #[test]
    fn reminders_are_off_until_asked_for_and_quiet_without_notices() {
        let dir = scratch("reminders");
        fs::create_dir_all(&dir).unwrap();
        // Settings saved before reminders existed still load, and nobody was asked.
        fs::write(
            dir.join(FILE),
            r#"{"vault": "/notes/a", "notifications": true}"#,
        )
        .unwrap();
        let older = AppSettings::load(&dir);
        assert_eq!(older.reminders, None);
        assert!(!older.reminds() && !older.names_todos());
        assert_eq!(older.reminds_before(), 0);
        AppSettings::update(&dir, |s| {
            s.reminders = Some(true);
            s.remind_before = Some(5);
        })
        .unwrap();
        let mut settings = AppSettings::load(&dir);
        assert!(settings.reminds() && !settings.names_todos());
        assert_eq!(settings.reminds_before(), 5);
        settings.remind_before = Some(-7);
        assert_eq!(settings.reminds_before(), 0);
        settings.notifications = Some(false);
        assert!(!settings.reminds());
    }

    #[test]
    fn unreadable_settings_fall_back_to_defaults_and_are_kept() {
        let dir = scratch("broken");
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join(FILE), "{ not json").unwrap();
        assert_eq!(AppSettings::load(&dir), AppSettings::default());
        AppSettings::update(&dir, |s| s.choose("/notes/a")).unwrap();
        assert_eq!(AppSettings::load(&dir).vault.as_deref(), Some("/notes/a"));
        assert_eq!(
            fs::read_to_string(dir.join("settings.unreadable.json")).unwrap(),
            "{ not json"
        );
    }

    #[test]
    fn one_bad_value_does_not_cost_the_other_settings() {
        let dir = scratch("one-bad");
        fs::create_dir_all(&dir).unwrap();
        fs::write(
            dir.join(FILE),
            r#"{"vault": "/notes/a", "extensionPort": 700000, "remotes": {"/notes/a": "git@example.com:a.git"}}"#,
        )
        .unwrap();
        AppSettings::update(&dir, |s| s.dark = Some(true)).unwrap();
        let loaded = AppSettings::load(&dir);
        assert_eq!(loaded.vault.as_deref(), Some("/notes/a"));
        assert!(loaded.confirmed_remote("/notes/a").is_some());
        assert_eq!((loaded.dark, loaded.extension_port), (Some(true), None));
    }

    #[test]
    fn settings_out_of_reach_are_not_written_over() {
        let dir = scratch("away");
        // A folder in the file's place cannot be read, whoever asks.
        fs::create_dir_all(dir.join(FILE)).unwrap();
        let refused = AppSettings::update(&dir, |s| s.choose("/notes/a")).unwrap_err();
        assert!(refused.to_string().contains("could not be read"));
        assert!(dir.join(FILE).is_dir());
    }

    #[test]
    fn new_vaults_go_to_the_documents_folder() {
        assert_eq!(
            default_vault(Some("/home/a/Documents".into()), Some("/home/a".into())),
            PathBuf::from("/home/a/Documents/Kasten")
        );
        assert_eq!(
            default_vault(None, Some("/home/a".into())),
            PathBuf::from("/home/a/Kasten")
        );
    }

    #[test]
    fn new_vaults_stay_out_of_a_synced_documents_folder() {
        assert_eq!(
            default_vault(
                Some("/home/a/OneDrive/Documents".into()),
                Some("/home/a".into())
            ),
            PathBuf::from("/home/a/Kasten")
        );
        // Nowhere better: the documents folder, and the chooser warns.
        assert_eq!(
            default_vault(
                Some("/home/a/Dropbox/Documents".into()),
                Some("/home/a/Dropbox".into())
            ),
            PathBuf::from("/home/a/Dropbox/Documents/Kasten")
        );
    }
}
