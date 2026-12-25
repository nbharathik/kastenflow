//! Starting Ollama or LM Studio's server on this computer, when the person
//! asks for it: only these two, by the whole path of the program found, with
//! no window and no shell. It is the person's own server, so it goes on when
//! the app closes.

use std::ffi::OsString;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

use crate::chat::cli::resolve::{Places, find};
use crate::chat::state::blocking;
use crate::plugins::latex::proc::sensitive;

/// How long a server may take to start.
const START: Duration = Duration::from_secs(10);

/// A local server the app knows how to find and start.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Local {
    Ollama,
    LmStudio,
}

impl Local {
    pub fn of_id(id: &str) -> Option<Local> {
        [Local::Ollama, Local::LmStudio]
            .into_iter()
            .find(|l| l.id() == id)
    }

    pub fn id(self) -> &'static str {
        match self {
            Local::Ollama => "ollama",
            Local::LmStudio => "lmstudio",
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            Local::Ollama => "Ollama",
            Local::LmStudio => "LM Studio",
        }
    }

    pub fn port(self) -> u16 {
        match self {
            Local::Ollama => 11434,
            Local::LmStudio => 1234,
        }
    }

    /// The address a provider for it is saved with, as the presets have it.
    pub fn base_url(self) -> &'static str {
        match self {
            Local::Ollama => "http://localhost:11434/v1",
            Local::LmStudio => "http://localhost:1234/v1",
        }
    }

    /// The program that starts it, and what it is told.
    fn program(self, windows: bool) -> (&'static [&'static str], &'static [&'static str]) {
        match (self, windows) {
            (Local::Ollama, true) => (&["ollama.exe"], &["serve"]),
            (Local::Ollama, false) => (&["ollama"], &["serve"]),
            (Local::LmStudio, true) => (&["lms.exe"], &["server", "start"]),
            (Local::LmStudio, false) => (&["lms"], &["server", "start"]),
        }
    }

    /// Where its installer puts the program, besides the usual folders.
    fn folders(self, places: &Places) -> Vec<PathBuf> {
        let under = |base: &Option<PathBuf>, rest: &str| base.as_ref().map(|b| b.join(rest));
        match self {
            Local::Ollama => vec![
                under(&places.local_app_data, "Programs/Ollama"),
                Some("/Applications/Ollama.app/Contents/Resources".into()),
            ],
            Local::LmStudio => vec![
                under(&places.home, ".lmstudio/bin"),
                under(&places.home, ".cache/lm-studio/bin"),
            ],
        }
        .into_iter()
        .flatten()
        .collect()
    }

    fn missing(self) -> &'static str {
        match self {
            Local::Ollama => {
                "Ollama was not found on this computer. Install it from ollama.com, then try again"
            }
            Local::LmStudio => {
                "LM Studio was not found on this computer. Install it from lmstudio.ai and open it once, then try again"
            }
        }
    }
}

/// The variables a server starts with: the person's own (Ollama reads its
/// models' folder and more from them), without any that holds a secret.
fn environment(vars: impl Iterator<Item = (OsString, OsString)>) -> Vec<(OsString, OsString)> {
    let vars: Vec<_> = vars.collect();
    // An AppImage points this at its own libraries, which are not the server's.
    let packed = vars.iter().any(|(name, _)| name == "APPIMAGE");
    vars.into_iter()
        .filter(|(name, _)| {
            name.to_str()
                .is_some_and(|n| !sensitive(n) && !(packed && n == "LD_LIBRARY_PATH"))
        })
        .collect()
}

/// Starts the program on its own: no window, no shell, and it goes on when
/// the app closes.
fn start(program: &Path, args: &[&str]) -> std::io::Result<std::process::Child> {
    let mut command = Command::new(program);
    command
        .args(args)
        .current_dir(crate::chat::cli::detect::home_folder())
        .env_clear()
        .envs(environment(std::env::vars_os()))
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        // No window, and a group of its own.
        command.creation_flags(0x0800_0000 | 0x0000_0200);
    }
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        command.process_group(0);
    }
    command.spawn()
}

fn listens(port: u16) -> bool {
    let at = std::net::SocketAddr::from(([127, 0, 0, 1], port));
    std::net::TcpStream::connect_timeout(&at, Duration::from_millis(300)).is_ok()
}

/// Starts `local` and waits until it answers.
fn start_and_wait(local: Local) -> Result<(), String> {
    if listens(local.port()) {
        return Ok(());
    }
    let places = Places::from_env();
    let (names, args) = local.program(cfg!(windows));
    let program = find(names, &local.folders(&places), &places, &|p: &Path| {
        p.is_file()
    })
    .ok_or(local.missing())?;
    let label = local.label();
    let mut child =
        start(&program.path, args).map_err(|err| format!("{label} could not be started: {err}"))?;
    let began = Instant::now();
    let mut failed = false;
    let up = loop {
        if listens(local.port()) {
            break true;
        }
        // LM Studio's command ends well once it has started the server.
        failed = failed || matches!(child.try_wait(), Ok(Some(status)) if !status.success());
        if failed || began.elapsed() >= START {
            break false;
        }
        std::thread::sleep(Duration::from_millis(200));
    };
    // Waited for on the side, so the system can clear it away when it ends.
    std::thread::spawn(move || child.wait());
    if up {
        Ok(())
    } else if failed {
        Err(format!(
            "{label} stopped as soon as it was started. Open {label} yourself, then try again"
        ))
    } else {
        Err(format!(
            "{label} was started but does not answer yet. Wait a moment, then try again"
        ))
    }
}

/// Starts Ollama or LM Studio's server on this computer.
#[tauri::command]
pub async fn chat_start_local(id: String) -> Result<(), String> {
    let local = Local::of_id(&id).ok_or("Only Ollama and LM Studio can be started from here")?;
    blocking(move || start_and_wait(local)).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_server_is_found_by_its_installers_folder_and_starts_without_secrets() {
        assert_eq!(Local::of_id("ollama"), Some(Local::Ollama));
        assert_eq!(Local::of_id("/bin/sh"), None);
        let home = std::env::temp_dir().join("someone");
        let places = Places {
            path: Some("relative".into()),
            home: Some(home.clone()),
            ..Places::default()
        };
        let lms = home.join(".lmstudio/bin/lms");
        let found = find(
            &["lms"],
            &Local::LmStudio.folders(&places),
            &places,
            &|p: &Path| p == lms || p == Path::new("relative/lms"),
        );
        assert_eq!(found.unwrap().path, lms);

        let vars = |list: &[&str]| {
            let list: Vec<_> = list.iter().map(|n| ((*n).into(), "x".into())).collect();
            let kept = environment(list.into_iter());
            kept.into_iter()
                .map(|(n, _)| n.into_string().unwrap())
                .collect::<Vec<_>>()
        };
        assert_eq!(
            vars(&["OLLAMA_MODELS", "OPENAI_API_KEY", "LD_LIBRARY_PATH"]),
            ["OLLAMA_MODELS", "LD_LIBRARY_PATH"]
        );
        assert_eq!(vars(&["APPIMAGE", "LD_LIBRARY_PATH"]), ["APPIMAGE"]);
    }
}
