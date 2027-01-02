//! The vault the window works on: `KASTEN_VAULT`, else the one chosen in
//! the app, opened through the engine on a thread of its own. A first
//! open, or one after `.kasten/cache/` went, rebuilds the index, which
//! takes seconds for a large vault, and the window must not stop while it
//! does. The window asks `vault_ready` before anything else;
//! a command asked sooner says the vault is still opening.

use std::path::{Path, PathBuf};
use std::sync::{Arc, OnceLock};

use kasten_core::Kasten;

/// How the open went.
struct Opened {
    kasten: Option<Arc<Kasten>>,
    /// The folder as the app is set to open it, which is how the window names it.
    folder: PathBuf,
    problem: Option<String>,
}

impl Opened {
    fn problem(problem: impl Into<String>) -> Opened {
        Opened {
            kasten: None,
            folder: PathBuf::new(),
            problem: Some(problem.into()),
        }
    }
}

pub struct OpenVault {
    opened: Arc<OnceLock<Opened>>,
}

impl OpenVault {
    /// Starts opening the vault the app is set to, with the app's settings
    /// in `settings_dir` and its own files about vaults (chats, rehearsals)
    /// in `data_dir`. `then` sets up around it (the watcher, what the
    /// window may show) before any command sees it.
    pub fn start(
        settings_dir: Option<PathBuf>,
        data_dir: Option<PathBuf>,
        then: impl FnOnce(&Arc<Kasten>) + Send + 'static,
    ) -> OpenVault {
        let opened = Arc::new(OnceLock::new());
        let slot = Arc::clone(&opened);
        let work = move || {
            let result = open(settings_dir.as_deref(), data_dir.as_deref());
            if let Some(kasten) = &result.kasten {
                // A slip while setting up must not leave the window waiting.
                let _ = crate::crash::caught(|| {
                    then(kasten);
                    Ok(())
                });
            }
            let _ = slot.set(result);
        };
        let started = std::thread::Builder::new()
            .name("kasten-open".into())
            .stack_size(crate::STACK_BYTES)
            .spawn(work);
        if let Err(err) = started {
            let _ = opened.set(Opened::problem(format!(
                "KastenFlow could not start opening the vault: {err}"
            )));
        }
        OpenVault { opened }
    }

    pub fn kasten(&self) -> Option<Arc<Kasten>> {
        self.opened.get().and_then(|opened| opened.kasten.clone())
    }

    /// The open vault's folder in each way it may be written: as the window
    /// names it, and as the disk has it. The two differ where a link leads to
    /// the vault, and always on Windows, where the disk's way is the long form
    /// (`\\?\C:\Notes`). No path may be held against one of them alone.
    pub fn folders(&self) -> Vec<PathBuf> {
        match self.opened.get() {
            Some(Opened {
                kasten: Some(kasten),
                folder,
                ..
            }) => vec![folder.clone(), kasten.root().to_path_buf()],
            _ => Vec::new(),
        }
    }

    /// The open vault, or why none is open.
    pub(crate) fn require(&self) -> Result<Arc<Kasten>, String> {
        match self.opened.get() {
            None => Err("KastenFlow is still opening the vault".into()),
            Some(opened) => opened
                .kasten
                .clone()
                .ok_or_else(|| opened.problem.clone().unwrap_or_default()),
        }
    }

    pub(crate) fn run<T>(
        &self,
        op: impl FnOnce(&Kasten) -> kasten_core::Result<T>,
    ) -> Result<T, String> {
        let kasten = self.require()?;
        crate::crash::caught(|| op(&kasten).map_err(|err| err.to_string()))
    }

    /// Waits, off the async threads, until the vault is open: Ok, or why
    /// it could not be.
    pub async fn ready(&self) -> Result<Arc<Kasten>, String> {
        let opened = Arc::clone(&self.opened);
        tauri::async_runtime::spawn_blocking(move || {
            let opened = opened.wait();
            match &opened.kasten {
                Some(kasten) => Ok(Arc::clone(kasten)),
                None => Err(opened.problem.clone().unwrap_or_default()),
            }
        })
        .await
        .map_err(crate::crash::joined)?
    }
}

/// Opens the vault the app is set to: `KASTEN_VAULT`, else the one chosen
/// in the app's settings in `settings_dir`.
fn open(settings_dir: Option<&Path>, data_dir: Option<&Path>) -> Opened {
    if let Some(dir) = settings_dir {
        // Before one is chosen: a vault that comes later is asked about.
        let settings = crate::app_settings::AppSettings::load(dir);
        let known: Vec<PathBuf> = settings
            .vault
            .iter()
            .chain(&settings.recent)
            .map(PathBuf::from)
            .collect();
        // Without it the person is asked once about their own vault.
        let _ = kasten_core::know_vaults(&known);
    }
    let Some(vault) = crate::vault_path::chosen(settings_dir) else {
        return Opened::problem("No vault is open yet. Create one or open a folder.");
    };
    if !vault.exists {
        return Opened::problem(format!("No vault folder at {}", vault.resolved));
    }
    if let Err(problem) = crate::commands::vaults::still_there(settings_dir, &vault.resolved) {
        return Opened::problem(problem);
    }
    // A vault the core cannot open is a problem the window shows, never a
    // crash.
    match crate::crash::caught(|| Kasten::open(&vault.resolved).map_err(|err| err.to_string())) {
        Ok(kasten) => {
            // Scheduled backups go only to the remote confirmed on this
            // computer.
            if let Some(dir) = settings_dir {
                let settings = crate::app_settings::AppSettings::load(dir);
                let folder = kasten.root().display().to_string();
                crate::commands::rescue::note_folder(dir, data_dir, &kasten);
                let confirmed = settings.confirmed_remote(&folder);
                // A GitHub backup that might be public waits for the first
                // look at who can see it (the backup thread's first ticks),
                // so not even one push goes out before that.
                crate::git_host::visibility::hand_over(&settings, &kasten, confirmed);
            }
            Opened {
                kasten: Some(Arc::new(kasten)),
                folder: PathBuf::from(&vault.resolved),
                problem: None,
            }
        }
        Err(problem) => Opened::problem(problem),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_command_asked_while_the_vault_opens_says_so() {
        let opening = OpenVault {
            opened: Arc::new(OnceLock::new()),
        };
        assert_eq!(
            opening.require().unwrap_err(),
            "KastenFlow is still opening the vault"
        );
        let failed = OpenVault {
            opened: Arc::new(OnceLock::new()),
        };
        let _ = failed
            .opened
            .set(Opened::problem("No vault folder at /gone"));
        assert_eq!(failed.require().unwrap_err(), "No vault folder at /gone");
        assert_eq!(
            tauri::async_runtime::block_on(failed.ready()).err(),
            Some("No vault folder at /gone".into())
        );
    }

    /// The window names a file by the folder as the person chose it, and the core by the folder as the disk has
    /// it: they differ where a link leads to the vault, and on Windows always (the long form `\\?\C:\…`).
    #[test]
    fn a_file_is_shown_however_the_folder_of_the_vault_is_written() {
        let dir = std::env::temp_dir().join(format!("kasten-open-vault-{}", std::process::id()));
        let (real, chosen) = (dir.join("real"), dir.join("chosen"));
        std::fs::create_dir_all(real.join("assets")).unwrap();
        std::fs::write(real.join("assets/a picture.svg"), "<svg/>").unwrap();
        std::fs::write(dir.join("beside.svg"), "<svg/>").unwrap();
        #[cfg(unix)]
        std::os::unix::fs::symlink(&real, &chosen).unwrap();
        #[cfg(windows)]
        std::fs::rename(&real, &chosen).unwrap();
        let settings = dir.join("settings");
        crate::app_settings::AppSettings::update(&settings, |s| {
            s.vault = Some(chosen.display().to_string());
        })
        .unwrap();

        let vault = OpenVault {
            opened: Arc::new(OnceLock::from(open(Some(&settings), None))),
        };
        let folders = vault.folders();
        assert!(!chosen.starts_with(&folders[1]), "{folders:?}");
        // What the window is told, and makes the address of a picture from.
        let told = crate::vault_path::chosen(Some(&settings)).unwrap().resolved;
        let status = |path: &Path| {
            let address: String = path
                .to_str()
                .unwrap()
                .bytes()
                .map(|byte| format!("%{byte:02X}"))
                .collect();
            let request = tauri::http::Request::builder()
                .uri(format!("asset://localhost/{address}"))
                .body(Vec::new())
                .unwrap();
            let shown = crate::vault_files::Shown {
                folders: &folders,
                allowed: &|_| true,
            };
            crate::vault_files::respond("main", &shown, &request).status()
        };
        for folder in [Path::new(&told), &folders[1]] {
            let picture = folder.join("assets").join("a picture.svg");
            assert_eq!(status(&picture), 200, "{}", picture.display());
        }
        assert_eq!(status(&dir.join("beside.svg")), 403);
        drop(vault);
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
