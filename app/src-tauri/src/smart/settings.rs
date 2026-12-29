//! What a person decides about a smart page: the page may show pictures from
//! the web, and a page an agent made may run. (Whether smart pages are on at
//! all is the Smart pages plugin's, in the vault, with a switch for each
//! project.) Each is set by a window command nothing but the
//! window's own code can call; an agent cannot, and a page's folder cannot say
//! it for itself. They are kept in the app's data folder, not in the vault, so
//! a vault that comes from someone else never brings a permission with it.

use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::own_files;

const FILE: &str = "smart-pages.json";

/// Reads and writes of the file one at a time.
static LOCK: Mutex<()> = Mutex::new(());

#[derive(Debug, Default, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
struct Stored {
    /// Ids of the pages that may show pictures from the web.
    web_images: BTreeSet<String>,
    /// What each of those pages' files were when the leave was given (a
    /// fingerprint of the folder): once they differ the leave is over, so
    /// code written afterwards does not inherit it. A leave kept by an older
    /// version has none and stands.
    web_images_code: BTreeMap<String, String>,
    /// Ids of the pages a person allowed to run after an agent made them.
    allowed: BTreeSet<String>,
    /// What the code of each of those pages was, each time a person said yes to it or changed it
    /// themselves (`code::Reading::stamp`), the newest last: the allow is for that code, and other code
    /// asks again. More than one, so that a person's Undo of their own edit does not ask. An allow kept
    /// by an older version has none; it is noted the first time it is looked at.
    allowed_code: BTreeMap<String, Vec<String>>,
    /// Pages whose frame began to load and has neither finished nor been closed (see `studio_starting`).
    smart_starting: BTreeMap<String, Starting>,
    /// A person allowed this vault's smart pages to run on this computer. The switch that turns them on
    /// is in the vault and travels with it; this is not.
    vault_allowed: bool,
    /// Code this computer saw a person make or allow, by the page it was seen in (its id; `template:<name>`
    /// for a template), the newest last. Code is looked for among all of them: a copy or a renamed page
    /// is the same code. A page's allow (`allowed_code`) is more: it also covers what an agent made.
    seen_code: BTreeMap<String, Vec<String>>,
    /// The newest entry of the vault's history when a page's code was last seen: what came before it is
    /// covered by that look.
    seen_at: BTreeMap<String, String>,
    /// The pages that were here when this began, or when the vault was allowed, have been noted as seen.
    seen_began: bool,
    /// Where smart pages were on when a person here last said so: the vault under an empty name, a project
    /// that says its own under its folder. The switches are vault data and a sync or an import can turn one
    /// on; this is not. None in a file of an older version.
    switch: Option<BTreeMap<String, bool>>,
    /// What a person allowed to run of the code pictures an agent wrote: a deck's vault path and the
    /// hash of the code they saw, as `<path>\n<hash>`. An allow given before it named the code (a
    /// deck's path alone) is not read: it let any later code run unseen.
    generator_code: BTreeSet<String>,
    /// What a person allowed to run of a Studio's code: the project's folder and the hash of all the
    /// code they saw, as `<folder>\n<hash>`. Code that changed is a new hash and asks again.
    studio_code: BTreeSet<String>,
    /// Studios whose frame began to load and has neither finished nor been closed, as `<folder>\n<hash>`, with
    /// the run of the app that began it. One left from an earlier run means the app was ended while the code
    /// loaded (a loop that never returns freezes the window): it is not started again unasked.
    studio_starting: BTreeMap<String, String>,
}

/// A page's start that has not finished: its code, and the run of the app that began it.
#[derive(Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
struct Starting {
    code: String,
    boot: String,
}

/// The most codes kept for one page.
const MOST_CODES: usize = 50;

fn file(dir: &Path) -> PathBuf {
    dir.join(FILE)
}

/// The folder a vault's permissions are kept in: a folder of its own under the app's data folder, named
/// by the vault's own folder (its real path, so two spellings of one folder are one vault). A person's
/// "Allow to run" is for the pages, decks and Studios of the vault they were given in: the ids and paths
/// they are kept by (`library/talk.deck`, a project's folder name, a page's id) are the same in a copy of
/// that vault and in another person's, and must not allow code there.
pub fn scope(base: &Path, vault_root: &Path) -> PathBuf {
    let root = fs::canonicalize(vault_root).unwrap_or_else(|_| vault_root.to_path_buf());
    let named = Sha256::digest(root.to_string_lossy().as_bytes());
    let name: String = named.iter().take(8).map(|b| format!("{b:02x}")).collect();
    base.join("permissions").join(name)
}

/// Where the open vault's permissions are kept; none while no vault is open (nothing is then allowed).
pub fn dir_for<R: tauri::Runtime>(app: &tauri::AppHandle<R>) -> Option<PathBuf> {
    use tauri::Manager;
    let base = app.path().app_local_data_dir().ok()?;
    let kasten = app.try_state::<crate::open_vault::OpenVault>()?.kasten()?;
    Some(scope(&base, kasten.root()))
}

fn load(dir: &Path) -> Stored {
    own_files::load(&file(dir))
}

/// Reads the file, lets `change` edit it, and writes it only if it changed.
fn update(dir: &Path, change: impl FnOnce(&mut Stored) -> bool) -> Result<(), String> {
    let _held = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let mut stored: Stored = own_files::to_change(&file(dir)).map_err(|e| e.to_string())?;
    if !change(&mut stored) {
        return Ok(());
    }
    own_files::save(&file(dir), &stored).map_err(|e| e.to_string())
}

fn read<T>(dir: Option<&Path>, none: T, from: impl FnOnce(&Stored) -> T) -> T {
    let Some(dir) = dir else { return none };
    let _held = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    from(&load(dir))
}

/// Whether the page with this id may show pictures from the web: a person gave
/// the leave, and the page's files are still the ones they gave it for
/// (`current` makes the fingerprint of the folder as it is now, and is called
/// only when there is a leave). A file that is missing or does not read says no.
pub fn web_images(dir: Option<&Path>, id: &str, current: &dyn Fn() -> String) -> bool {
    let kept = read(dir, None, |stored| {
        stored
            .web_images
            .contains(id)
            .then(|| stored.web_images_code.get(id).cloned())
    });
    match kept {
        None => false,
        // An older leave, given before the files were noted.
        Some(None) => true,
        Some(Some(was)) => was == current(),
    }
}

/// Allows or forbids pictures from the web for the page with this id, as its
/// files are now (`fingerprint`).
pub fn set_web_images(dir: &Path, id: &str, allow: bool, fingerprint: &str) -> Result<(), String> {
    update(dir, |stored| {
        if allow {
            let new = stored.web_images.insert(id.to_owned());
            let old = stored
                .web_images_code
                .insert(id.to_owned(), fingerprint.to_owned());
            new || old.as_deref() != Some(fingerprint)
        } else {
            let was = stored.web_images.remove(id);
            let noted = stored.web_images_code.remove(id).is_some();
            was || noted
        }
    })
}

/// Whether a person allowed the page with this id to run. Missing or unread
/// says no.
pub fn allowed(dir: Option<&Path>, id: &str) -> bool {
    read(dir, false, |stored| stored.allowed.contains(id))
}

/// An allow as an older version kept it, with no word on the code.
#[cfg(test)]
pub fn set_allowed(dir: &Path, id: &str) -> Result<(), String> {
    update(dir, |stored| stored.allowed.insert(id.to_owned()))
}

/// A person's "Allow to run" for the page with this id, whose code is now `stamp`.
pub fn set_allowed_code(dir: &Path, id: &str, stamp: &str) -> Result<(), String> {
    update(dir, |stored| {
        let new = stored.allowed.insert(id.to_owned());
        let codes = stored.allowed_code.entry(id.to_owned()).or_default();
        if codes.last().is_some_and(|last| last == stamp) {
            return new;
        }
        codes.retain(|code| code != stamp);
        codes.push(stamp.to_owned());
        let over = codes.len().saturating_sub(MOST_CODES);
        codes.drain(..over);
        true
    })
}

/// Whether a person allowed the page with this id to run the code `stamp`. An allow with no code noted
/// (kept by an older version) stands, and is noted for this code from here on; one that cannot be noted
/// does not, or any later code would run under it. With `note` false it stands and stays unnoted.
/// Missing or unread says no.
pub fn allowed_code(dir: Option<&Path>, id: &str, stamp: &str, note: bool) -> bool {
    let kept = read(dir, None, |stored| {
        stored
            .allowed
            .contains(id)
            .then(|| stored.allowed_code.get(id).cloned().unwrap_or_default())
    });
    let (Some(dir), Some(codes)) = (dir, kept) else {
        return false;
    };
    if !codes.is_empty() {
        return codes.iter().any(|code| code == stamp);
    }
    if !note {
        return true;
    }
    // Two looks at once: the first one's code is noted, and the other is held to it.
    let mut stands = false;
    let noted = update(dir, |stored| {
        if !stored.allowed.contains(id) {
            return false;
        }
        let codes = stored.allowed_code.entry(id.to_owned()).or_default();
        let first = codes.is_empty();
        if first {
            codes.push(stamp.to_owned());
        }
        stands = codes.iter().any(|code| code == stamp);
        first
    });
    noted.is_ok() && stands
}

/// Notes, before its frame is made, that the page's code (`stamp`) began to load in the run of the app
/// called `boot`; flushed, as a Studio's (`set_studio_starting`).
pub fn set_starting(dir: &Path, id: &str, stamp: &str, boot: &str) -> Result<(), String> {
    let starting = Starting {
        code: stamp.to_owned(),
        boot: boot.to_owned(),
    };
    update(dir, |stored| {
        if stored.smart_starting.get(id) == Some(&starting) {
            return false;
        }
        stored.smart_starting.insert(id.to_owned(), starting);
        true
    })
}

/// The page's frame loaded or was closed, or a person said to start it again.
pub fn clear_starting(dir: &Path, id: &str) -> Result<(), String> {
    update(dir, |stored| stored.smart_starting.remove(id).is_some())
}

/// The code of the page that began to load in an earlier run of the app (not `boot`) and never finished.
/// Missing or unread says none.
pub fn left_unfinished(dir: Option<&Path>, id: &str, boot: &str) -> Option<String> {
    read(dir, None, |stored| {
        stored
            .smart_starting
            .get(id)
            .filter(|start| start.boot != boot)
            .map(|start| start.code.clone())
    })
}

/// Whether a person allowed the smart pages of the vault this folder is for to run on this computer.
/// Missing or unread says no, and so does no folder at all (no vault is open).
pub fn vault_allowed(dir: Option<&Path>) -> bool {
    read(dir, false, |stored| stored.vault_allowed)
}

/// A person's "Allow them on this computer" for the vault this folder is for: once, for all its pages.
pub fn set_vault_allowed(dir: &Path) -> Result<(), String> {
    update(dir, |stored| {
        !std::mem::replace(&mut stored.vault_allowed, true)
    })
}

/// The key a template's code is seen under.
fn template_key(slug: &str) -> String {
    format!("template:{slug}")
}

impl Stored {
    /// Notes `stamp` as seen for `key`; whether that is news.
    fn see(&mut self, key: &str, stamp: &str, at: Option<&str>) -> bool {
        let codes = self.seen_code.entry(key.to_owned()).or_default();
        let new = codes.last().is_none_or(|last| last != stamp);
        if new {
            codes.retain(|code| code != stamp);
            codes.push(stamp.to_owned());
            let over = codes.len().saturating_sub(MOST_CODES);
            codes.drain(..over);
        }
        let moved = at.is_some_and(|at| {
            self.seen_at
                .insert(key.to_owned(), at.to_owned())
                .as_deref()
                != Some(at)
        });
        new || moved
    }
}

/// Notes that this computer saw a person make or allow the code `stamp` in the page `id`, or saw the page
/// run with it. `at` is the newest entry of the history from before the code was read.
pub fn set_seen(dir: &Path, id: &str, stamp: &str, at: Option<&str>) -> Result<(), String> {
    update(dir, |stored| stored.see(id, stamp, at))
}

/// Notes the code of a template a person kept here.
pub fn set_template_seen(dir: &Path, slug: &str, stamp: &str) -> Result<(), String> {
    update(dir, |stored| stored.see(&template_key(slug), stamp, None))
}

/// Whether this computer saw a person make or allow the code `stamp`, in whatever page. Missing or unread
/// says no.
pub fn seen(dir: Option<&Path>, stamp: &str) -> bool {
    read(dir, false, |stored| {
        stored
            .seen_code
            .values()
            .flatten()
            .any(|code| code == stamp)
    })
}

/// The entry of the history at which the code of the page `id` was last seen.
pub fn seen_at(dir: Option<&Path>, id: &str) -> Option<String> {
    read(dir, None, |stored| stored.seen_at.get(id).cloned())
}

/// Every smart page and template there is, with what its code is now, and the switches as they are.
struct Here {
    codes: Vec<(String, String)>,
    at: Option<String>,
    switch: BTreeMap<String, bool>,
}

fn here(kasten: &kasten_core::Kasten) -> Here {
    // Before the code is read: an entry that comes in meanwhile is not covered.
    let at = kasten.newest_entry();
    let pages = super::listing::every(kasten)
        .into_iter()
        .filter_map(|path| {
            let id = super::page::read(kasten, &path).ok()?.meta.id?;
            Some((id, super::code::Reading::of(kasten, &path).ok()?.stamp))
        });
    let templates = kasten.smart_templates().unwrap_or_default();
    let templates = templates.into_iter().filter_map(|info| {
        let template = kasten.smart_template(&info.slug).ok()?;
        Some((
            template_key(&info.slug),
            super::code::stamp_of(&template.files),
        ))
    });
    Here {
        codes: pages.chain(templates).collect(),
        at,
        switch: switches(kasten),
    }
}

/// Where smart pages are on or off now, by what the vault says.
fn switches(kasten: &kasten_core::Kasten) -> BTreeMap<String, bool> {
    let own = kasten
        .project_smart_settings()
        .into_iter()
        .map(|(folder, says)| (folder, says == kasten_core::ProjectSmart::On));
    let vault = kasten.config().plugin_enabled(kasten_core::SMART_PLUGIN);
    own.chain([(String::new(), vault)]).collect()
}

/// Takes the pages that are here now as seen, and the switches as this computer's: when a person allows
/// the vault's pages, and once for a vault that was in use before this was kept.
pub fn see_what_is_here(dir: &Path, kasten: &kasten_core::Kasten) -> Result<(), String> {
    let here = here(kasten);
    update(dir, |stored| {
        for (key, stamp) in &here.codes {
            stored.see(key, stamp, here.at.as_deref());
            // An allow of an old version that names no code is for the code there is now.
            if stored.allowed.contains(key) {
                let codes = stored.allowed_code.entry(key.clone()).or_default();
                if codes.is_empty() {
                    codes.push(stamp.clone());
                }
            }
        }
        stored.seen_began = true;
        stored.switch = Some(here.switch);
        true
    })
}

/// A person here turned smart pages on or off: for the vault (`project` none) or for one project, which
/// may also go back to following the vault (`on` none). On is also their word that this vault's smart pages
/// may run on this computer. The other switches stay as this computer knows them.
pub fn person_switched(
    dir: &Path,
    kasten: &kasten_core::Kasten,
    project: Option<&str>,
    on: Option<bool>,
) -> Result<(), String> {
    let now = switches(kasten);
    update(dir, |stored| {
        // A vault allowed by an older version keeps what it had; in a new one nothing else was said yet.
        let known = stored.vault_allowed;
        let switch = stored
            .switch
            .get_or_insert_with(|| now.into_iter().map(|(at, on)| (at, on && known)).collect());
        let key = project.unwrap_or_default();
        match on {
            Some(on) => switch.insert(key.to_owned(), on),
            None => switch.remove(key),
        };
        if on == Some(true) {
            stored.vault_allowed = true;
            stored.seen_began = true;
        }
        true
    })
}

/// Whether smart pages are on for a page of `project` though nobody here turned them on: a sync, an import
/// or another program did.
pub fn switched_elsewhere(
    dir: Option<&Path>,
    kasten: &kasten_core::Kasten,
    project: Option<&str>,
) -> bool {
    if !kasten.smart_enabled_for_project(project) {
        return false;
    }
    read(dir, false, |stored| {
        stored.switch.as_ref().is_some_and(|switch| {
            let own = project.and_then(|project| switch.get(project));
            !own.or_else(|| switch.get("")).copied().unwrap_or(false)
        })
    })
}

/// A person allowed the pages of `project` (none: of no project) to run as the switches are now.
pub fn accept_switch(
    dir: &Path,
    kasten: &kasten_core::Kasten,
    project: Option<&str>,
) -> Result<(), String> {
    let own = project.filter(|p| kasten.project_smart(p) == kasten_core::ProjectSmart::On);
    if own.is_none()
        && let Some(project) = project
    {
        person_switched(dir, kasten, Some(project), None)?;
    }
    person_switched(dir, kasten, own, Some(true))
}

/// Written under the permissions folder once the vaults that were open when this rule began have been
/// counted; its presence is "that is done".
const SWITCH_MARKER: &str = "smart-vault-switch.done";

/// Run at each start with the vault just opened (`smart_on`: its own switch, or a project's, is on).
/// The first time this runs on this computer, a vault that is open and has the switch on counts as
/// allowed here, so nothing a person already uses stops. Never again: a vault that is opened later and
/// arrives with the switch on (copied, cloned, synced in) waits for the person's say. Says whether it
/// allowed the vault.
pub fn migrate_open_vault(base: &Path, vault_root: &Path, smart_on: bool) -> Result<bool, String> {
    if base.join("permissions").join(SWITCH_MARKER).exists() {
        return Ok(false);
    }
    if smart_on {
        set_vault_allowed(&scope(base, vault_root))?;
    }
    close_migration(base)?;
    Ok(smart_on)
}

/// Ends the counting without allowing anything: a start with no vault to open (a new install) has none
/// that was open, so the first vault a person opens afterwards is not counted either.
pub fn close_migration(base: &Path) -> Result<(), String> {
    let folder = base.join("permissions");
    fs::create_dir_all(&folder).map_err(|e| e.to_string())?;
    fs::write(
        folder.join(SWITCH_MARKER),
        b"The vault that was open when this began was counted.\n",
    )
    .map_err(|e| e.to_string())
}

/// At setup, before any vault opens: with none chosen (a new install) the counting ends here.
pub fn begin<R: tauri::Runtime>(app: &tauri::AppHandle<R>, settings_dir: Option<&Path>) {
    use tauri::Manager;
    if crate::vault_path::chosen(settings_dir).is_some() {
        return;
    }
    if let Ok(base) = app.path().app_local_data_dir() {
        let _ = close_migration(&base);
    }
}

/// When the vault has opened: counts it, once, if it was open before this rule began and has the switch on
/// (the vault's own, or a project's). A failure only means one more click for the person.
pub fn vault_opened<R: tauri::Runtime>(app: &tauri::AppHandle<R>, kasten: &kasten_core::Kasten) {
    use tauri::Manager;
    let Ok(base) = app.path().app_local_data_dir() else {
        return;
    };
    let on = kasten.config().plugin_enabled(kasten_core::SMART_PLUGIN)
        || kasten
            .project_smart_settings()
            .values()
            .any(|setting| *setting == kasten_core::ProjectSmart::On);
    let _ = migrate_open_vault(&base, kasten.root(), on);
    let _ = begin_seeing(&scope(&base, kasten.root()), kasten);
}

/// At the first start that keeps what was seen, before anything is synced: a vault whose pages a person had
/// allowed here goes on as it is, and only what comes later is asked about.
pub fn begin_seeing(dir: &Path, kasten: &kasten_core::Kasten) -> Result<(), String> {
    let due = read(Some(dir), false, |stored| {
        stored.vault_allowed && !stored.seen_began
    });
    if due {
        see_what_is_here(dir, kasten)
    } else {
        Ok(())
    }
}

/// The hash of a code picture's code (SHA-256, in hex): what a person's "Allow to run" is kept for,
/// and what they are shown beside the code.
pub fn code_hash(code: &str) -> String {
    Sha256::digest(code.as_bytes())
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect()
}

/// The key an allow is kept under; none for a code picture in no deck, or a hash that is not one.
fn code_key(deck: &str, hash: &str) -> Result<String, String> {
    let deck = deck.trim();
    if deck.is_empty() {
        return Err("A code picture that is not in a deck is asked about every time, so this choice cannot be kept.".to_owned());
    }
    if hash.len() != 64 || !hash.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err("The code could not be identified, so this choice cannot be kept.".to_owned());
    }
    Ok(format!("{deck}\n{}", hash.to_ascii_lowercase()))
}

/// The key a Studio's allow is kept under; why not when the folder or the hash is not one.
fn studio_key(folder: &str, hash: &str) -> Result<String, String> {
    if folder.is_empty() || folder.contains(['/', '\\', '\n']) {
        return Err("That is not a Studio.".to_owned());
    }
    if hash.len() != 64 || !hash.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err("The code could not be identified, so this choice cannot be kept.".to_owned());
    }
    Ok(format!("{folder}\n{}", hash.to_ascii_lowercase()))
}

/// Whether a person allowed this code (by its hash) to run in the Studio in this project folder.
/// Missing or unread says no.
pub fn studio_allowed(dir: Option<&Path>, folder: &str, hash: &str) -> bool {
    let Ok(key) = studio_key(folder, hash) else {
        return false;
    };
    read(dir, false, |stored| stored.studio_code.contains(&key))
}

/// A person's "Allow to run" for this code (by its hash) in the Studio in this project folder.
pub fn set_studio_allowed(dir: &Path, folder: &str, hash: &str) -> Result<(), String> {
    let key = studio_key(folder, hash)?;
    update(dir, |stored| stored.studio_code.insert(key))
}

/// Notes, before its frame is made, that the Studio's code (by its hash) began to load in the run of the
/// app called `boot`. The file is flushed first: a frame that never returns freezes the window, and the
/// note is how the next start knows.
pub fn set_studio_starting(dir: &Path, folder: &str, hash: &str, boot: &str) -> Result<(), String> {
    let key = studio_key(folder, hash)?;
    update(dir, |stored| {
        stored
            .studio_starting
            .insert(key, boot.to_owned())
            .as_deref()
            != Some(boot)
    })
}

/// The Studio's frame loaded or was closed: nothing is left unfinished for it, whatever code it was.
pub fn clear_studio_starting(dir: &Path, folder: &str) -> Result<(), String> {
    let prefix = format!("{folder}\n");
    update(dir, |stored| {
        let before = stored.studio_starting.len();
        stored
            .studio_starting
            .retain(|key, _| !key.starts_with(&prefix));
        stored.studio_starting.len() != before
    })
}

/// Whether this code of the Studio began to load in an earlier run of the app (not `boot`) and never
/// finished. Missing or unread says no.
pub fn studio_left_unfinished(dir: Option<&Path>, folder: &str, hash: &str, boot: &str) -> bool {
    let Ok(key) = studio_key(folder, hash) else {
        return false;
    };
    read(dir, false, |stored| {
        stored
            .studio_starting
            .get(&key)
            .is_some_and(|began| began != boot)
    })
}

/// Whether a person allowed this code (by its hash) to run in the deck at this vault path. Missing
/// or unread says no, and so does a code picture in no deck.
pub fn generator_allowed(dir: Option<&Path>, deck: &str, hash: &str) -> bool {
    let Ok(key) = code_key(deck, hash) else {
        return false;
    };
    read(dir, false, |stored| stored.generator_code.contains(&key))
}

/// A person's "Allow to run" for this code (by its hash) in the deck at this vault path. Nothing is
/// kept for a code picture in no deck.
pub fn set_generator_allowed(dir: &Path, deck: &str, hash: &str) -> Result<(), String> {
    let key = code_key(deck, hash)?;
    update(dir, |stored| stored.generator_code.insert(key))
}
