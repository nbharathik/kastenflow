//! The commands the window calls for its terminals: what can run here, the
//! person's yes, and the terminals themselves.

use std::path::{Path, PathBuf};
use std::sync::Arc;

use kasten_core::guard::{Foreign, GuardFile, GuardFileState, GuardSession};
use kasten_core::{Instant, Kasten};
use serde::Serialize;
use tauri::ipc::{Channel, InvokeResponseBody};
use tauri::{AppHandle, Manager, State};

use super::programs::{self, Kind, Program};
use super::pty::{Out, Spec};
use super::{Terminal, agree, config_dir, data_dir, env, shelter, shim, tell};
use crate::app_settings::AppSettings;
use crate::chat::cli::mcp::plain;
use crate::chat::cli::prefs::AllPrefs;
use crate::chat::cli::resolve::Places;
use crate::git_host::visibility::repo_of;
use crate::open_vault::OpenVault;

const PLUGIN: &str = "terminal";

/// A program a terminal can run.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentInfo {
    id: Kind,
    label: &'static str,
    found: bool,
    install: &'static str,
    docs: &'static str,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TerminalInfo {
    agents: Vec<AgentInfo>,
    agreed: bool,
    files: GuardFileState,
    history: bool,
    left_out: usize,
    protect_url: Option<String>,
    /// What the vault itself starts for agents, and a mark of it for the yes.
    starts: Vec<Foreign>,
    mark: String,
}

/// A terminal that was started.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Opened {
    id: String,
    session: Option<String>,
}

/// The vault's folder as the app's settings name it.
fn folder(kasten: &Kasten) -> String {
    kasten.root().display().to_string()
}

/// How the files for agents stand taken together: as the worst of them.
pub(super) fn standing(files: &[GuardFile]) -> GuardFileState {
    use GuardFileState::{Missing, Outdated, Ready, Unreadable};
    [Unreadable, Missing, Outdated]
        .into_iter()
        .find(|state| files.iter().any(|f| f.state == *state))
        .unwrap_or(Ready)
}

/// The page at GitHub where a rule for the backup's branch is made, when `remote` is there.
pub(super) fn protect_url(remote: Option<&str>) -> Option<String> {
    let repo = repo_of(remote?)?;
    Some(format!(
        "https://github.com/{repo}/settings/rules/new?target=branch"
    ))
}

/// Where the programs are looked for on this computer, and the one for `kind`.
fn look(kind: Kind, saved: &str, folders: &[PathBuf], vault: &Path) -> Option<Program> {
    match kind {
        Kind::Shell => programs::shell(std::env::var_os("SHELL").map(Into::into), folders, vault),
        Kind::ClaudeCode => programs::agent(kind, saved, folders, vault),
        // Settings keep a path for Claude Code only.
        Kind::Codex => programs::agent(kind, "", folders, vault),
    }
}

#[tauri::command(async)]
pub fn terminal_info(app: AppHandle, vault: State<'_, OpenVault>) -> Result<TerminalInfo, String> {
    crate::plugins::require(&app, PLUGIN)?;
    let kasten = vault.require()?;
    let config = config_dir(&app)?;
    let settings = AppSettings::load(&config);
    let saved = AllPrefs::load(&config).claude_code.command;
    let folders = programs::folders(&Places::from_env(), kasten.root());
    let agents = Kind::ALL
        .into_iter()
        .map(|kind| AgentInfo {
            id: kind,
            label: kind.label(),
            found: look(kind, &saved, &folders, kasten.root()).is_some(),
            install: kind.install(cfg!(windows)),
            docs: kind.docs(),
        })
        .collect();
    let history = kasten.has_history();
    let files = standing(&vault.run(Kasten::guard_files)?);
    let foreign = kasten.guard_foreign();
    let mark = agree::mark(&foreign.all);
    Ok(TerminalInfo {
        agents,
        // Without the files no agent starts, so whoever took them out is shown them, and asked, again.
        agreed: files != GuardFileState::Missing
            && agree::agreed(&settings, &folder(&kasten), &mark),
        files,
        history,
        left_out: if history {
            vault.run(Kasten::files_outside_history)?
        } else {
            0
        },
        protect_url: protect_url(settings.confirmed_remote(&folder(&kasten))),
        starts: foreign.starts,
        mark,
    })
}

#[tauri::command(async)]
pub fn terminal_guard_preview(vault: State<'_, OpenVault>) -> Result<Vec<GuardFile>, String> {
    vault.run(Kasten::guard_files)
}

/// The person read what the files say and lets agents work in this vault.
/// `seen` is the mark of what the vault starts itself, as they were shown it.
/// Without it the files are written, and what they were not shown is asked about at the next start.
#[tauri::command(async)]
pub fn terminal_agree(
    app: AppHandle,
    vault: State<'_, OpenVault>,
    seen: Option<String>,
) -> Result<(), String> {
    crate::plugins::require(&app, PLUGIN)?;
    let kasten = vault.require()?;
    let now = || agree::mark(&kasten.guard_foreign().all);
    let before = now();
    if seen.as_ref().is_some_and(|seen| *seen != before) {
        return Err(
            "What this vault starts for agents has just changed. Close this and look at it again"
                .to_owned(),
        );
    }
    vault.run(|k| k.write_guard_files(Instant::now()))?;
    if seen.is_none() && !before.is_empty() {
        return Ok(());
    }
    agree::set(&config_dir(&app)?, &folder(&kasten), Some(&now()))
}

/// Takes the files out again, and the yes with them: the next agent asks first.
#[tauri::command(async)]
pub fn terminal_guard_remove(app: AppHandle, vault: State<'_, OpenVault>) -> Result<(), String> {
    let kasten = vault.require()?;
    agree::set(&config_dir(&app)?, &folder(&kasten), None)?;
    vault.run(|k| k.remove_guard_files(Instant::now()))?;
    Ok(())
}

/// Agrees that an agent may start in the vault: it keeps history, the person
/// said yes, and the files that hold the agent are there. Files from an
/// earlier version are brought up to date.
pub(super) fn may_start(kasten: &Kasten, agreed: bool) -> Result<(), String> {
    if !kasten.has_history() {
        return Err("This vault keeps no history, so what an agent does could not be undone. Turn on history first".to_owned());
    }
    if !agreed {
        return Err("Agents may not work in this vault yet. Say yes to that first".to_owned());
    }
    let state = || {
        kasten
            .guard_files()
            .map(|f| standing(&f))
            .map_err(|e| e.to_string())
    };
    let mut now = state()?;
    if now == GuardFileState::Outdated {
        kasten
            .write_guard_files(Instant::now())
            .map_err(|e| e.to_string())?;
        now = state()?;
    }
    match now {
        GuardFileState::Ready => Ok(()),
        GuardFileState::Unreadable => Err("One of the files for agents cannot be read, so no agent starts. Look at the files for agents and mend it first".to_owned()),
        _ => Err("The files that tell agents the rules are not in this vault. Add them first".to_owned()),
    }
}

/// Claude Code asks KastenFlow's check through a hook: with hooks switched off in the vault, nothing would be checked.
pub(super) fn check_is_on(kind: Kind, off_in: Option<&str>) -> Result<(), String> {
    match off_in {
        Some(path) if kind == Kind::ClaudeCode => Err(format!(
            "“disableAllHooks” in {path} switches KastenFlow's check off, so Claude Code does not start. Take that line out first"
        )),
        _ => Ok(()),
    }
}

/// The folder for a new copy of the vault, among the app's own data.
fn copy_folder(app: &AppHandle) -> Result<PathBuf, String> {
    let name = format!("{}-{}", Instant::now().millis, std::process::id());
    Ok(data_dir(app)?.join("agent-copies").join(name))
}

/// The folder a program works in. Windows spells a resolved one `\\?\C:\Notes`: PowerShell shows that before
/// every line, and `cmd` and Git Bash do not work in it.
pub(super) fn work_folder(place: PathBuf) -> PathBuf {
    if place.to_str().is_some_and(|at| at.starts_with(r"\\?\")) {
        PathBuf::from(plain(&place))
    } else {
        place
    }
}

/// Starts to watch a session of `kind` where the vault keeps history.
fn begin(
    app: &AppHandle,
    kasten: &Kasten,
    kind: Kind,
    safe: bool,
) -> Result<Option<GuardSession>, String> {
    if !kasten.has_history() {
        return Ok(None);
    }
    let copy = safe.then(|| copy_folder(app)).transpose()?;
    // An agent in a copy can still reach the vault's own history by its whole path.
    shelter(&data_dir(app)?, kasten);
    crate::crash::caught(|| {
        kasten
            .guard_start(kind.client(), copy.as_deref(), Instant::now())
            .map(Some)
            .map_err(|e| e.to_string())
    })
}

#[tauri::command(async)]
pub fn terminal_open(
    app: AppHandle,
    kind: Kind,
    cols: u16,
    rows: u16,
    safe: bool,
    output: Channel<InvokeResponseBody>,
) -> Result<Opened, String> {
    crate::plugins::require(&app, PLUGIN)?;
    let terminal = app.state::<Terminal>();
    let kasten = app.state::<OpenVault>().require()?;
    let config = config_dir(&app)?;
    // A shell is the person's own: nothing is asked of it, and it works on the vault itself.
    let safe = safe && kind.is_agent();
    if kind.is_agent() {
        crate::crash::caught(|| {
            let foreign = kasten.guard_foreign();
            let mark = agree::mark(&foreign.all);
            let agreed = agree::agreed(&AppSettings::load(&config), &folder(&kasten), &mark);
            may_start(&kasten, agreed)?;
            check_is_on(kind, foreign.check_off.as_deref())
        })?;
    }
    let saved = AllPrefs::load(&config).claude_code.command;
    let mut folders = programs::folders(&Places::from_env(), kasten.root());
    let program = look(kind, &saved, &folders, kasten.root()).ok_or_else(|| match kind {
        Kind::Shell => "No shell was found on this computer".to_owned(),
        _ => format!("{} was not found on this computer", kind.label()),
    })?;
    // The `kasten` command the agents work with comes before any other of that name.
    folders.insert(0, shim::folder(&data_dir(&app)?)?);

    let session = begin(&app, &kasten, kind, safe)?;
    let id = session.as_ref().map(|s| s.id.clone());
    if let Some(id) = &id {
        terminal.live.held().insert(id.clone());
    }
    let place = session
        .as_ref()
        .and_then(|s| s.copy.as_ref())
        .map_or_else(|| kasten.root().to_owned(), PathBuf::from);
    let worker = id.as_ref().filter(|_| kind.is_agent());
    let worker = worker.map(|session| env::Worker {
        client: kind.client(),
        session,
        copy_of: safe.then(|| kasten.root()),
    });
    let spec = Spec {
        program: program.path,
        args: program.args,
        env: env::build(
            std::env::vars_os().collect(),
            &place,
            &folders,
            worker.as_ref(),
        ),
        cwd: work_folder(place),
        shell: !kind.is_agent(),
    };
    let ended = {
        let (app, kasten, id) = (app.clone(), Arc::clone(&kasten), id.clone());
        move || {
            if let Some(id) = id {
                app.state::<Terminal>().live.end(&kasten, &id);
                tell(&app, &id);
            }
        }
    };
    let opened = terminal
        .ptys
        .open(&spec, cols, rows, move |out| send(&output, out), ended);
    match opened {
        Ok(terminal) => {
            if let Some(id) = &id {
                tell(&app, id);
            }
            Ok(Opened {
                id: terminal,
                session: id,
            })
        }
        Err(problem) => {
            if let Some(id) = &id {
                terminal.live.end(&kasten, id);
                if safe {
                    // Nothing ran in the copy, so nothing in it is missed; the start's own problem is told.
                    let _ = kasten.discard_copy(id, Instant::now());
                }
            }
            Err(problem)
        }
    }
}

/// Hands `out` to the page: output as bytes, the end as `{"exit": code}`.
fn send(output: &Channel<InvokeResponseBody>, out: Out) {
    let body = match out {
        Out::Bytes(bytes) => InvokeResponseBody::Raw(bytes),
        Out::Exit(code) => {
            InvokeResponseBody::Json(serde_json::json!({ "exit": code }).to_string())
        }
    };
    // A page that is gone hears nothing; the program ends with the app or by `terminal_close`.
    let _ = output.send(body);
}

// Typing, sizes and acknowledgements only hand something on, which takes no
// time, and they are taken in the order they come: on threads of their own two
// keys typed quickly could change places.
#[tauri::command]
pub fn terminal_write(
    terminal: State<'_, Terminal>,
    id: String,
    data: String,
) -> Result<(), String> {
    terminal.ptys.write(&id, data.as_bytes())
}

#[tauri::command]
pub fn terminal_resize(
    terminal: State<'_, Terminal>,
    id: String,
    cols: u16,
    rows: u16,
) -> Result<(), String> {
    terminal.ptys.resize(&id, cols, rows)
}

#[tauri::command]
pub fn terminal_ack(terminal: State<'_, Terminal>, id: String, bytes: usize) {
    terminal.ptys.ack(&id, bytes);
}

#[tauri::command(async)]
pub fn terminal_busy(terminal: State<'_, Terminal>, id: String) -> bool {
    terminal.ptys.busy(&id)
}

#[tauri::command(async)]
pub fn terminal_close(terminal: State<'_, Terminal>, id: String) {
    terminal.ptys.close(&id);
}
