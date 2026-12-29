//! The folder a program runs in while it is only asked a question (its
//! version, whether it is signed in): a new, empty one in the system's
//! temporary folder. There is nothing in it to read as instructions or
//! settings, no file of another program's name to be started in its place, and
//! nothing of the person's to write to. It goes away with what the program left.

use std::fs::{self, DirBuilder};
use std::path::{Path, PathBuf};
use std::time::Duration;

pub struct EmptyFolder(PathBuf);

impl EmptyFolder {
    /// Makes the folder, for this user alone. The temporary folder may be shared
    /// with other users, so its name cannot be guessed, and one that is there
    /// already is an error, never used.
    pub fn new() -> Result<EmptyFolder, String> {
        let mut bytes = [0u8; 16];
        getrandom::fill(&mut bytes).map_err(|e| e.to_string())?;
        let name: String = bytes.iter().map(|b| format!("{b:02x}")).collect();
        let path = std::env::temp_dir().join(format!("kastenflow-agent-{name}"));
        #[cfg_attr(windows, allow(unused_mut))]
        let mut builder = DirBuilder::new();
        #[cfg(unix)]
        {
            use std::os::unix::fs::DirBuilderExt;
            builder.mode(0o700);
        }
        builder.create(&path).map_err(|e| e.to_string())?;
        Ok(EmptyFolder(path))
    }

    pub fn path(&self) -> &Path {
        &self.0
    }
}

impl Drop for EmptyFolder {
    fn drop(&mut self) {
        // On Windows a program that was just ended may hold its folder a moment longer.
        for _ in 0..10 {
            if fs::remove_dir_all(&self.0).is_ok() || !self.0.exists() {
                return;
            }
            std::thread::sleep(Duration::from_millis(50));
        }
    }
}
