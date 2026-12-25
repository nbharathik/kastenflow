//! The terminals against stand-in programs: small shell scripts in a folder of
//! the test's own, never a coding agent.

mod agree;
mod env;
mod flow;
mod programs;
#[cfg(unix)]
mod pty;
#[cfg(unix)]
mod pty_end;
mod start;

use std::path::PathBuf;

/// An empty folder for the test called `name`.
fn scratch(name: &str) -> PathBuf {
    let dir = std::env::temp_dir()
        .join(format!("kasten-terminal-{}", std::process::id()))
        .join(name);
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).unwrap();
    dir.canonicalize().unwrap()
}

/// A program at `path` that says its own name.
fn program(path: &std::path::Path) -> PathBuf {
    std::fs::create_dir_all(path.parent().unwrap()).unwrap();
    std::fs::write(path, "#!/bin/sh\necho \"$0\"\n").unwrap();
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o755)).unwrap();
    }
    path.to_owned()
}
