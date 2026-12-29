//! The programs a terminal can run, and where they are: Claude Code, Codex and
//! the person's shell. Each is started by its whole path. One in the vault, or
//! in a folder the search path names only in part, is never taken: an agent
//! could have put it there.

use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::chat::cli::Agent;
use crate::chat::cli::resolve::{self, Places};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Kind {
    ClaudeCode,
    Codex,
    Shell,
}

impl Kind {
    pub const ALL: [Kind; 3] = [Kind::ClaudeCode, Kind::Codex, Kind::Shell];

    /// The name its session and its changes carry.
    pub fn client(self) -> &'static str {
        match self {
            Kind::ClaudeCode => "claude-code",
            Kind::Codex => "codex",
            Kind::Shell => kasten_core::guard::sessions::SHELL,
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            Kind::ClaudeCode => "Claude Code",
            Kind::Codex => "Codex",
            Kind::Shell => "Shell",
        }
    }

    pub fn is_agent(self) -> bool {
        self != Kind::Shell
    }

    /// The one command that installs it, from its own documentation.
    pub fn install(self, windows: bool) -> &'static str {
        match (self, windows) {
            (Kind::ClaudeCode, false) => "curl -fsSL https://claude.ai/install.sh | bash",
            (Kind::ClaudeCode, true) => "irm https://claude.ai/install.ps1 | iex",
            (Kind::Codex, false) => "curl -fsSL https://chatgpt.com/codex/install.sh | sh",
            (Kind::Codex, true) => {
                "powershell -ExecutionPolicy ByPass -c \"irm https://chatgpt.com/codex/install.ps1 | iex\""
            }
            (Kind::Shell, _) => "",
        }
    }

    pub fn docs(self) -> &'static str {
        match self {
            Kind::ClaudeCode => "https://code.claude.com/docs/en/setup",
            Kind::Codex => "https://github.com/openai/codex#readme",
            Kind::Shell => "",
        }
    }

    fn files(self, windows: bool) -> &'static [&'static str] {
        match (self, windows) {
            (Kind::ClaudeCode, _) => Agent::ClaudeCode.programs(windows),
            (Kind::Codex, true) => &["codex.exe", "codex.cmd"],
            (Kind::Codex, false) => &["codex"],
            (Kind::Shell, _) => &[],
        }
    }
}

/// A program to start, and what it is started with.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Program {
    pub path: PathBuf,
    pub args: Vec<String>,
}

/// The folders to look in, and the search path of what is started: the
/// person's own, then the usual places the programs are installed to. An app
/// started from the desktop gets a search path without those on macOS and Linux.
pub fn folders(places: &Places, vault: &Path) -> Vec<PathBuf> {
    let mut out = resolve::folders(places);
    if !places.windows {
        let home = |rest: &str| places.home.as_ref().map(|h| h.join(rest));
        out.extend(
            [
                Some(PathBuf::from("/opt/homebrew/bin")),
                Some(PathBuf::from("/usr/local/bin")),
                Some(PathBuf::from("/home/linuxbrew/.linuxbrew/bin")),
                home(".npm-global/bin"),
                home(".volta/bin"),
                home(".bun/bin"),
            ]
            .into_iter()
            .flatten(),
        );
        out.extend(home(".nvm/versions/node").iter().flat_map(|n| nvm(n)));
        out.extend(["/usr/bin", "/bin", "/usr/sbin", "/sbin"].map(PathBuf::from));
    }
    let vault = plain(vault);
    let mut kept: Vec<PathBuf> = Vec::new();
    for dir in out {
        if dir.is_dir() && !plain(&dir).starts_with(&vault) && !kept.contains(&dir) {
            kept.push(dir);
        }
    }
    kept
}

/// The programs of each Node version nvm keeps, the newest version first.
fn nvm(versions: &Path) -> Vec<PathBuf> {
    let number = |path: &Path| -> Vec<u32> {
        let name = path.file_name().unwrap_or_default().to_string_lossy();
        name.trim_start_matches('v')
            .split('.')
            .map(|part| part.parse().unwrap_or(0))
            .collect()
    };
    let mut found: Vec<PathBuf> = std::fs::read_dir(versions)
        .into_iter()
        .flatten()
        .flatten()
        .map(|entry| entry.path())
        .collect();
    found.sort_by_key(|path| std::cmp::Reverse(number(path)));
    found.into_iter().map(|path| path.join("bin")).collect()
}

/// `path` as the disk has it, links followed.
fn plain(path: &Path) -> PathBuf {
    path.canonicalize().unwrap_or_else(|_| path.to_owned())
}

/// Whether `file` can be started, and is nothing the vault brought.
fn usable(file: &Path, vault: &Path) -> bool {
    let Ok(meta) = file.metadata() else {
        return false;
    };
    #[cfg(unix)]
    let runs = {
        use std::os::unix::fs::PermissionsExt;
        meta.permissions().mode() & 0o111 != 0
    };
    #[cfg(not(unix))]
    let runs = true;
    meta.is_file() && runs && !file.starts_with(vault) && !plain(file).starts_with(plain(vault))
}

/// The agent `kind`'s program: at the whole path the person `saved` in
/// Settings, else in one of `folders`.
pub fn agent(kind: Kind, saved: &str, folders: &[PathBuf], vault: &Path) -> Option<Program> {
    let start = |path| Program {
        path,
        args: Vec::new(),
    };
    let saved = saved.trim();
    if !saved.is_empty() {
        return resolve::resolve_with_command(Agent::ClaudeCode, saved)
            .map(|found| found.path)
            .filter(|path| usable(path, vault))
            .map(start);
    }
    folders
        .iter()
        .flat_map(|dir| kind.files(cfg!(windows)).iter().map(|name| dir.join(name)))
        .find(|file| usable(file, vault))
        .map(start)
}

/// The person's shell: `named` (`$SHELL`) where the system has that, else the usual ones.
#[cfg(unix)]
pub fn shell(named: Option<PathBuf>, _folders: &[PathBuf], vault: &Path) -> Option<Program> {
    let usual = if cfg!(target_os = "macos") {
        ["/bin/zsh", "/bin/bash", "/bin/sh"]
    } else {
        ["/bin/bash", "/usr/bin/bash", "/bin/sh"]
    };
    named
        .filter(|path| path.is_absolute())
        .into_iter()
        .chain(usual.map(PathBuf::from))
        .find(|path| usable(path, vault))
        .map(|path| {
            // On a Mac only a login shell reads the file that sets the search
            // path, and every terminal there starts one.
            let knows = ["zsh", "bash", "fish"].map(std::ffi::OsStr::new);
            let login =
                cfg!(target_os = "macos") && path.file_name().is_some_and(|n| knows.contains(&n));
            Program {
                path,
                args: login.then(|| "-l".to_owned()).into_iter().collect(),
            }
        })
}

/// PowerShell 7 where it is installed, else the PowerShell Windows brings, else `cmd`.
#[cfg(windows)]
pub fn shell(_named: Option<PathBuf>, folders: &[PathBuf], vault: &Path) -> Option<Program> {
    let under = |name: &str, usual: &str, rest: &str| {
        PathBuf::from(std::env::var_os(name).unwrap_or_else(|| usual.into())).join(rest)
    };
    let system = |rest: &str| under("SystemRoot", "C:\\Windows", rest);
    let installed = under(
        "ProgramFiles",
        "C:\\Program Files",
        "PowerShell\\7\\pwsh.exe",
    );
    std::iter::once(installed)
        .chain(folders.iter().map(|dir| dir.join("pwsh.exe")))
        .chain([
            system("System32\\WindowsPowerShell\\v1.0\\powershell.exe"),
            system("System32\\cmd.exe"),
        ])
        .find(|path| usable(path, vault))
        .map(|path| Program {
            args: (!path.ends_with("cmd.exe"))
                .then(|| "-NoLogo".to_owned())
                .into_iter()
                .collect(),
            path,
        })
}
