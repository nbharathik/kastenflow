//! Who may run a smart page. There is no approval of each version: a page
//! runs in a sandbox that reaches the vault only through the agent rules. The
//! exceptions wait once for a person's "Allow to run":
//! - a page an agent made while agents were held to Review (or one whose making
//!   a person accepted as a held change);
//! - a page nobody can vouch for: written as plain files (by an agent with file
//!   tools of its own, a sync tool or a script), so its first commit is the
//!   `external` kind, or it has none yet. It waits in every mode but
//!   Autonomous, where an agent's page runs too;
//! - every page of a vault whose smart pages this computer has not yet been told
//!   may run (`vault_blocked`): the switch is vault data and arrives with a
//!   copied or cloned vault, the permission does not.
//!
//! The answer to "who made it" is the author of the commit that first brought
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
use std::sync::{Mutex, OnceLock};

use kasten_core::config_keys::AgentMode;
use kasten_core::history::CommitInfo;
use kasten_core::policy::AUTONOMOUS_APPROVER;
use kasten_core::{Instant, Kasten, NoteFile};
use serde::Serialize;

use super::settings;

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
    /// This computer has not been told that the vault's smart pages may run: they
    /// all wait, whoever made them.
    #[serde(default)]
    pub vault_blocked: bool,
    /// A person has to allow it to run before it does.
    pub needs_allow: bool,
    /// A person allowed it.
    pub allowed: bool,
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
    let id = note.meta.id.as_deref().unwrap_or_default();
    let allowed = !id.is_empty() && settings::allowed(data_dir, id);
    let vault_blocked = !settings::vault_allowed(data_dir);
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
    Trust {
        needs_allow: (waits && !allowed) || vault_blocked,
        made_by,
        unknown_maker: (history_off || outside) && !allowed,
        written_outside: outside && !allowed,
        vault_blocked,
        allowed,
    }
}

/// A person's "Allow to run" for the page with this id: the page, and (they have said yes to a
/// page that runs code here) the vault's smart pages on this computer, once.
pub fn allow_run(dir: &Path, id: &str) -> Result<(), String> {
    settings::set_vault_allowed(dir)?;
    settings::set_allowed(dir, id)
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
pub fn may_open(
    kasten: &Kasten,
    note: &NoteFile,
    data_dir: Option<&Path>,
    now: Instant,
) -> Result<(), String> {
    // The page's project says, else the vault's plugin: off until a person turns it on.
    if !kasten.smart_enabled_for_page(&note.meta.path) {
        return Err(off_words(kasten));
    }
    let trust = trust(kasten, note, data_dir, now);
    if trust.vault_blocked {
        return Err(VAULT_WORDS.to_owned());
    }
    if trust.needs_allow {
        return Err(match trust.made_by {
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
    Ok(())
}
