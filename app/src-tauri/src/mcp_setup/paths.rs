//! Where each app keeps its MCP settings, and whether the app is on this computer at all (its settings folder is there).

use std::path::{Path, PathBuf};

/// The folders the paths are made from: the person's home, and on Windows the roaming app data folder.
#[derive(Debug, Clone)]
pub struct Homes {
    pub home: PathBuf,
    pub roaming: Option<PathBuf>,
    /// `CODEX_HOME`, when the person moved Codex's folder.
    pub codex_home: Option<PathBuf>,
}

impl Homes {
    pub fn from_env() -> Homes {
        Homes {
            home: crate::chat::cli::detect::home_folder(),
            roaming: std::env::var_os("APPDATA").map(Into::into),
            codex_home: std::env::var_os("CODEX_HOME").map(Into::into),
        }
    }

    /// The folder desktop apps keep their settings in: `%APPDATA%` on Windows, Application Support on a Mac, `~/.config` elsewhere.
    fn app_data(&self) -> PathBuf {
        if cfg!(windows) {
            self.roaming
                .clone()
                .unwrap_or_else(|| self.home.join("AppData").join("Roaming"))
        } else if cfg!(target_os = "macos") {
            self.home.join("Library").join("Application Support")
        } else {
            self.home.join(".config")
        }
    }
}

/// An app whose settings file one-step setup writes.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FileApp {
    ClaudeDesktop,
    Cursor,
    VsCode,
    Codex,
}

impl FileApp {
    pub const ALL: [FileApp; 4] = [
        FileApp::ClaudeDesktop,
        FileApp::Cursor,
        FileApp::VsCode,
        FileApp::Codex,
    ];

    pub fn id(self) -> &'static str {
        match self {
            FileApp::ClaudeDesktop => "claude-desktop",
            FileApp::Cursor => "cursor",
            FileApp::VsCode => "vscode",
            FileApp::Codex => "codex",
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            FileApp::ClaudeDesktop => "Claude Desktop (chat)",
            FileApp::Cursor => "Cursor",
            FileApp::VsCode => "VS Code",
            FileApp::Codex => "Codex",
        }
    }

    /// The settings file.
    pub fn file(self, homes: &Homes) -> PathBuf {
        match self {
            FileApp::ClaudeDesktop => homes
                .app_data()
                .join("Claude")
                .join("claude_desktop_config.json"),
            FileApp::Cursor => homes.home.join(".cursor").join("mcp.json"),
            FileApp::VsCode => homes.app_data().join("Code").join("User").join("mcp.json"),
            FileApp::Codex => homes
                .codex_home
                .clone()
                .unwrap_or_else(|| homes.home.join(".codex"))
                .join("config.toml"),
        }
    }

    /// The app is on this computer: the folder of its settings file is there (a fresh install may have no file yet).
    pub fn installed(self, homes: &Homes) -> bool {
        self.file(homes).parent().is_some_and(Path::is_dir)
    }

    /// The key the servers are listed under in a JSON file; none for Codex, whose file is TOML.
    pub fn section(self) -> Option<&'static str> {
        match self {
            FileApp::ClaudeDesktop | FileApp::Cursor => Some("mcpServers"),
            FileApp::VsCode => Some("servers"),
            FileApp::Codex => None,
        }
    }

    pub fn parse(id: &str) -> Option<FileApp> {
        FileApp::ALL.into_iter().find(|app| app.id() == id)
    }
}
