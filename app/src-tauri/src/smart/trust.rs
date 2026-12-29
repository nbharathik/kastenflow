//! Who may run a smart page. Code this computer saw a person make or allow runs
//! unasked: it is in a sandbox that reaches the vault only through the agent
//! rules. Any other waits for a person's "Allow to run", which is for the code
//! they said yes to: other code asks again, unless the change was the person's
//! own (`renote_after`), and the frame is served that code and no other
//! (`code`). These wait:
//! - code that came from elsewhere (`elsewhere`): pulled from the backup, joined
//!   by a sync, or brought by a bundle, whoever its commits name. A commit's
//!   author is only a word anybody who may push can write, so it is not asked.
//!   What counts is what was seen here, kept in the app's data folder
//!   (`settings::seen`), and git's own record of what was written on this
//!   computer (`Kasten::smart_code_made_here`), which covers an agent's writes;
//! - a page an agent made while agents were held to Review (or one whose making
//!   a person accepted as a held change);
//! - a page nobody can vouch for: written as plain files (by an agent with file
//!   tools of its own, a sync tool or a script), so its first commit is the
//!   `external` kind, or it has none yet. It waits in every mode but
//!   Autonomous, where an agent's page runs too;
//! - every page of a vault whose smart pages this computer has not yet been told
//!   may run (`vault_blocked`), or that a sync or an import turned on: the switch
//!   is vault data and arrives with a copied, cloned or synced vault, the
//!   permission does not.
//!
//! Of code from here, "who made it" is the author of the commit that first brought
//! the page into the vault, which an agent cannot write as a person; a copy or a
//! page made from a template follows the commit's `Kasten-Copy-Of` back to the
//! page it came from. The gate follows who MADE the page, not who last wrote its
//! code: an agent that later adds code to a person's page, in a mode that lets
//! it write, runs without the click (in Review the person accepted that change
//! anyway). With History off nothing says who made a page: in Review every page
//! then waits for a click. The permission is kept in the app's data folder by
//! the page's id (`settings`); and a switch turns all of it off.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock, PoisonError, RwLock};

use kasten_core::config_keys::AgentMode;
use kasten_core::history::CommitInfo;
use kasten_core::policy::AUTONOMOUS_APPROVER;
use kasten_core::{Instant, Kasten, NoteFile};
use serde::Serialize;

use super::code::Reading;
use super::runtime::Runtime;
use super::{page, settings};

/// Held (to write) while a person's own change to an allowed page is made and noted, and (to read)
/// while a page's code is compared with what was allowed: a look in between would say that the person's
/// own change has to be allowed.
static NOTING: RwLock<()> = RwLock::new(());

/// What the window needs to decide whether to show a smart page or ask first.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Trust {
    /// The agent's client name, when an agent made the page.
    pub made_by: Option<String>,
    /// Nothing says who made the page, and it waits for a person's choice all
    /// the same: History is off and agents are held to Review, or the page was
    /// written outside KastenFlow (`written_outside`).
    #[serde(default)]
    pub unknown_maker: bool,
    /// The page's files were written as plain files, not through KastenFlow.
    #[serde(default)]
    pub written_outside: bool,
    /// The page's code was not made or allowed on this computer: it came with a sync,
    /// an import or another program, and is asked about once.
    #[serde(default)]
    pub elsewhere: bool,
    /// This computer has not been told that the vault's smart pages may run: they
    /// all wait, whoever made them.
    #[serde(default)]
    pub vault_blocked: bool,
    /// A person has to allow it to run before it does.
    pub needs_allow: bool,
    /// A person allowed it.
    pub allowed: bool,
    /// A person allowed it, and its code is not what it was then: why it waits.
    #[serde(default)]
    pub changed: bool,
    /// This code began to load in an earlier run of the app and never finished: it
    /// is not started again until the person says so or the code changes.
    #[serde(default)]
    pub unfinished: bool,
    /// The page's code as it is now, without its settings, for telling whether a
    /// page on screen is still the page in the vault. Empty when it could not be read.
    #[serde(default)]
    pub code: String,
    /// All that an allow is for, as it is now: "Allow to run" says it back, so a choice
    /// is never kept for code that came after the look. Empty when it could not be read.
    #[serde(default)]
    pub stamp: String,
}

/// The client in a commit's author (`agent:claude-code`), or the author.
pub fn client_name(author: &str) -> String {
    author.strip_prefix("agent:").unwrap_or(author).to_owned()
}

/// Who made a page, from the commit that first brought it in.
#[derive(Debug, Clone)]
enum Maker {
    /// A person, in the app.
    Person,
    /// An agent's client and who accepted its change.
    Agent {
        client: String,
        approved_by: Option<String>,
    },
    /// Nobody the app can name: written as plain files, outside any op.
    Outside,
}

type Key = (PathBuf, String, String);

/// Makers already read. The first commit of a page never changes, but finding
/// it walks the vault's history, so it is done once per page and run.
fn known() -> &'static Mutex<HashMap<Key, Maker>> {
    static KNOWN: OnceLock<Mutex<HashMap<Key, Maker>>> = OnceLock::new();
    KNOWN.get_or_init(Mutex::default)
}

/// A change the watcher saw outside KastenFlow and committed as such: the
/// commit's message starts `external:` and it is a person's commit by
/// author, which is all an outside write can be recorded as.
fn written_outside(first: &CommitInfo) -> bool {
    !first.agent && first.summary.starts_with("external:")
}

/// Who made `note`. Without History nothing says (and nothing is kept), so the
/// page is a person's: the sandbox and the agent rules still hold, and Review
/// holds every page (`trust`). With History, a page with no commit yet is a
/// person's only while its first edit waits for the commit the app makes after a
/// quiet spell; one that is not waiting was written outside, and its answer is
/// not kept, as its commit is still to come.
fn maker(kasten: &Kasten, note: &NoteFile) -> Maker {
    let id = note.meta.id.as_deref().unwrap_or_default();
    let key = (
        kasten.root().to_path_buf(),
        id.to_owned(),
        note.meta.path.clone(),
    );
    if let Some(found) = known().lock().unwrap_or_else(|e| e.into_inner()).get(&key) {
        return found.clone();
    }
    if !kasten.has_history() {
        return Maker::Person;
    }
    let Some(first) = kasten.first_commit(&note.meta.path).ok().flatten() else {
        let waiting = kasten.pending_edits().contains(&note.meta.path);
        return if waiting {
            Maker::Person
        } else {
            Maker::Outside
        };
    };
    let maker = if first.agent {
        Maker::Agent {
            client: client_name(&first.author),
            approved_by: first.approved_by,
        }
    } else if written_outside(&first) {
        Maker::Outside
    } else {
        Maker::Person
    };
    known()
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .insert(key, maker.clone());
    maker
}

/// Who made `note` and whether it waits for a person.
pub fn trust(kasten: &Kasten, note: &NoteFile, data_dir: Option<&Path>, now: Instant) -> Trust {
    examine(kasten, note, data_dir, now).trust
}

/// What a look at a page finds.
struct Look {
    trust: Trust,
    /// The code that was looked at; why not, when it could not be read.
    code: Result<Reading, String>,
}

fn examine(kasten: &Kasten, note: &NoteFile, data_dir: Option<&Path>, now: Instant) -> Look {
    let id = note.meta.id.as_deref().unwrap_or_default();
    let (given, stands, code) = {
        let _held = NOTING.read().unwrap_or_else(PoisonError::into_inner);
        let code = Reading::of(kasten, &note.meta.path);
        let given = !id.is_empty() && settings::allowed(data_dir, id);
        // Code that cannot be read is not the code a person allowed.
        let stands = given
            && code
                .as_ref()
                .is_ok_and(|code| allowed_as_it_is(data_dir, id, code));
        (given, stands, code)
    };
    let vault_blocked = !settings::vault_allowed(data_dir)
        || settings::switched_elsewhere(data_dir, kasten, note.meta.project.as_deref());
    let maker = maker(kasten, note);
    let (made_by, held_change) = match &maker {
        Maker::Agent {
            client,
            approved_by,
        } => (
            Some(client.clone()),
            approved_by
                .as_deref()
                .is_some_and(|by| by != AUTONOMOUS_APPROVER),
        ),
        _ => (None, false),
    };
    let mode = kasten.agent_mode(note.meta.project.as_deref(), now);
    let review = mode == AgentMode::Review;
    // With History off nothing says who made a page, so where agents are held
    // to Review no page runs before a person has allowed it.
    let history_off = !kasten.has_history() && review;
    // A page written as plain files has no maker to vouch for it, in any mode but Autonomous.
    let outside = matches!(maker, Maker::Outside) && mode != AgentMode::Autonomous;
    let waits = made_by.is_some() && (held_change || review) || history_off || outside;
    let known = stands
        || code.as_ref().is_ok_and(|code| {
            known_here(kasten, data_dir, note, code, mode == AgentMode::Autonomous)
        });
    let allowed = if waits { stands } else { given && known };
    let unfinished = settings::left_unfinished(data_dir, id, crate::studio::boot())
        .is_some_and(|began| code.as_ref().map_or(true, |code| code.stamp == began));
    let trust = Trust {
        changed: given && !allowed && code.is_ok(),
        unfinished,
        code: code
            .as_ref()
            .map_or_else(|_| String::new(), |c| c.code.clone()),
        stamp: code
            .as_ref()
            .map_or_else(|_| String::new(), |c| c.stamp.clone()),
        needs_allow: (waits && !allowed) || !known || vault_blocked,
        elsewhere: !known && !history_off && !outside,
        made_by,
        unknown_maker: (history_off || outside) && !allowed,
        written_outside: outside && !allowed,
        vault_blocked,
        allowed,
    };
    Look { trust, code }
}

/// Whether `code` is code this computer knows: a person here made or allowed it, or every change to it since the
/// last look was written here (in Autonomous, also past KastenFlow). A page with no code runs nothing.
fn known_here(
    kasten: &Kasten,
    data_dir: Option<&Path>,
    note: &NoteFile,
    code: &Reading,
    outside: bool,
) -> bool {
    let id = note.meta.id.as_deref().unwrap_or_default();
    code.is_empty()
        || settings::seen(data_dir, &code.stamp)
        || kasten.smart_code_made_here(
            &note.meta.path,
            settings::seen_at(data_dir, id).as_deref(),
            outside,
        )
}

/// Whether the allow of the page with this id is for `code`. One an older version kept stands for a
/// page with no code yet too (nothing runs), and is not noted for that: the folder may only be away.
fn allowed_as_it_is(data_dir: Option<&Path>, id: &str, code: &Reading) -> bool {
    settings::allowed_code(data_dir, id, &code.stamp, !code.is_empty())
}

/// A person's "Allow to run" for the page `note`: the page with the code it has, and (they have said
/// yes to a page that runs code here) the vault's smart pages on this computer, once. `seen` is the
/// stamp of the code they were asked about, when the window says it: other code is not allowed by it.
pub fn allow_run(
    kasten: &Kasten,
    note: &NoteFile,
    dir: &Path,
    seen: Option<&str>,
) -> Result<(), String> {
    let _held = NOTING.read().unwrap_or_else(PoisonError::into_inner);
    let at = kasten.newest_entry();
    let code = as_seen(kasten, &note.meta.path, seen)?;
    if !settings::vault_allowed(Some(dir)) {
        // "This vault has pages that run code": the ones it has now.
        settings::see_what_is_here(dir, kasten)?;
        settings::set_vault_allowed(dir)?;
    } else if settings::switched_elsewhere(Some(dir), kasten, note.meta.project.as_deref()) {
        settings::accept_switch(dir, kasten, note.meta.project.as_deref())?;
    }
    let id = note.meta.id.as_deref().unwrap_or_default();
    settings::set_seen(dir, id, &code.stamp, at.as_deref())?;
    settings::set_allowed_code(dir, id, &code.stamp)
}

/// The page's code as it is now, when it still is what the person looked at (`seen`, its stamp).
fn as_seen(kasten: &Kasten, page: &str, seen: Option<&str>) -> Result<Reading, String> {
    let code = Reading::of(kasten, page)
        .map_err(|e| format!("The page's code could not be read, so it was not allowed: {e}"))?;
    if seen.is_some_and(|seen| !seen.is_empty() && seen != code.stamp) {
        return Err(
            "The code changed after you looked at it. Look at what it is now, then allow it."
                .to_owned(),
        );
    }
    Ok(code)
}

/// A person's choice whether the page may show pictures from the web. A leave is for the code they
/// looked at (`seen`): when it changed since, nothing is given. Taking it back always works.
pub fn set_pictures(
    kasten: &Kasten,
    dir: &Path,
    page: &str,
    allow: bool,
    seen: Option<&str>,
) -> Result<(), String> {
    let id = super::page::read(kasten, page)?.meta.id.unwrap_or_default();
    let leave = if allow {
        as_seen(kasten, page, seen)?.leave
    } else {
        String::new()
    };
    settings::set_web_images(dir, &id, allow, &leave)
}

/// What a person's own change did to one file of the page's folder.
pub enum Touched {
    /// It holds what the core's op says it wrote: its path in the folder, and the op's hash.
    Is(String, String),
    /// It was taken out.
    Gone(String),
    /// It was put back from an earlier version, whatever that held.
    PutBack(String),
}

/// Makes a person's own change to the code or the settings of the page at `page`, and, when the page
/// was known here or allowed as it was before, notes the same of it as the change left it. `touched` says which
/// files the change was about: if any other file is not what it was, somebody else wrote at the same
/// time, nothing is noted, and the page asks. Never call it for an agent's change.
///
/// A failure to note is not a failure of the change: it means one more click for the person.
pub fn renote_after<T, E>(
    kasten: &Kasten,
    data_dir: Option<&Path>,
    page: &str,
    change: impl FnOnce() -> Result<T, E>,
    touched: impl FnOnce(&T) -> Vec<Touched>,
) -> Result<T, E> {
    let _held = NOTING.write().unwrap_or_else(PoisonError::into_inner);
    let before = data_dir.and_then(|dir| {
        let note = page::read(kasten, page).ok()?;
        let at = kasten.newest_entry();
        let code = Reading::of(kasten, page).ok()?;
        let id = note.meta.id.clone()?;
        let allowed = settings::allowed(Some(dir), &id) && allowed_as_it_is(Some(dir), &id, &code);
        (allowed || known_here(kasten, Some(dir), &note, &code, false))
            .then_some((dir, id, at, code, allowed))
    });
    let done = change()?;
    if let Some((dir, id, at, before, allowed)) = before
        && let Ok(after) = Reading::of(kasten, page)
        && only(&before, &after, &touched(&done))
    {
        let _ = settings::set_seen(dir, &id, &after.stamp, at.as_deref());
        if allowed {
            let _ = settings::set_allowed_code(dir, &id, &after.stamp);
        }
    }
    Ok(done)
}

/// Whether `after` is `before` with `touched` done to it and nothing else.
fn only(before: &Reading, after: &Reading, touched: &[Touched]) -> bool {
    let about = |rel: &str| {
        touched.iter().find(|t| match t {
            Touched::Is(path, _) | Touched::Gone(path) | Touched::PutBack(path) => path == rel,
        })
    };
    let as_said = after.files().iter().all(|file| match about(&file.rel) {
        Some(Touched::Is(_, hash)) => *hash == file.hash,
        Some(Touched::Gone(_)) => false,
        Some(Touched::PutBack(_)) => true,
        None => before.has(file),
    });
    let nothing_missing = before.files().iter().all(|file| {
        matches!(about(&file.rel), Some(Touched::Gone(_)))
            || after.files().iter().any(|now| now.rel == file.rel)
    });
    as_said && nothing_missing
}

/// Why smart pages are off for `note`, in plain words.
pub(super) fn off_words(kasten: &Kasten) -> String {
    if kasten.config().plugin_enabled(kasten_core::SMART_PLUGIN) {
        "Smart pages are turned off for this project. Change it in the project's settings."
            .to_owned()
    } else {
        "Smart pages are off. Turn them on in Settings → Plugins.".to_owned()
    }
}

/// What a vault's pages wait behind until this computer has been told they may run.
pub const VAULT_WORDS: &str = "This vault has pages that run code. Allow them on this computer?";

/// Whether a frame may begin for `note`; the words say why not.
#[cfg(test)]
pub fn may_open(
    kasten: &Kasten,
    note: &NoteFile,
    data_dir: Option<&Path>,
    now: Instant,
) -> Result<(), String> {
    look_to_open(kasten, note, data_dir, now).map(drop)
}

/// Begins a frame for `note`: its secret. It is served the reading that was checked here and nothing else
/// for as long as it lives, so code that arrives meanwhile is looked at first. The start is noted, and flushed, before the frame exists, as a Studio's is:
/// code that never returns freezes the whole window, and the note is how the next start knows not to
/// run it again unasked.
pub fn open_frame(
    kasten: &Kasten,
    runtime: &Runtime,
    note: &NoteFile,
    data_dir: Option<&Path>,
    now: Instant,
) -> Result<String, String> {
    // Before the look, so that an entry that comes in meanwhile is not covered by it.
    let at = kasten.newest_entry();
    let code = look_to_open(kasten, note, data_dir, now)?.code?;
    let id = note.meta.id.as_deref().unwrap_or_default();
    if let Some(dir) = data_dir {
        let _ = settings::set_seen(dir, id, &code.stamp, at.as_deref());
        // Without the note the page only loses this guard, which is no reason to keep it from running.
        let _ = settings::set_starting(dir, id, &code.stamp, crate::studio::boot());
    }
    runtime.open_frame_of(id, Some(code))
}

/// The look that a frame may begin after; the words say why it may not.
fn look_to_open(
    kasten: &Kasten,
    note: &NoteFile,
    data_dir: Option<&Path>,
    now: Instant,
) -> Result<Look, String> {
    // The page's project says, else the vault's plugin: off until a person turns it on.
    if !kasten.smart_enabled_for_page(&note.meta.path) {
        return Err(off_words(kasten));
    }
    let look = examine(kasten, note, data_dir, now);
    let trust = &look.trust;
    if trust.vault_blocked {
        return Err(VAULT_WORDS.to_owned());
    }
    if trust.changed {
        return Err(format!(
            "The code of “{}” changed since you allowed it. Allow it to run again first.",
            note.meta.title
        ));
    }
    if trust.elsewhere {
        return Err(format!(
            "The code of “{}” was not made on this computer. Allow it to run first.",
            note.meta.title
        ));
    }
    if trust.needs_allow {
        return Err(match &trust.made_by {
            Some(client) => format!(
                "“{}” was made by {client}. Allow it to run first.",
                note.meta.title
            ),
            None if trust.written_outside => format!(
                "“{}” was written outside KastenFlow, so it is not known who made it. Allow it to run first.",
                note.meta.title
            ),
            None => format!(
                "“{}” was made by an agent. Allow it to run first.",
                note.meta.title
            ),
        });
    }
    if trust.unfinished {
        return Err(format!(
            "“{}” did not finish starting last time. Try it again, or look at its code first.",
            note.meta.title
        ));
    }
    Ok(look)
}
