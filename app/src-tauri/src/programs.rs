//! Starting a program that is not the app's own. It is named by its full path,
//! so that a file of the same name in the folder the app runs in (the vault,
//! when the app is started from a terminal there) is never started in its
//! place, and it does not get the keys and tokens the app's own environment
//! may hold.

use std::ffi::OsString;
use std::path::{Path, PathBuf};
use std::process::Command;

use crate::chat::cli::detect::home_folder;
use crate::plugins::latex::engines::find_program;
use crate::plugins::latex::proc::secret;

/// The program called `name` on the search path. A relative entry there, which
/// means the current folder, does not count.
pub(crate) fn on_path(name: &str) -> Option<PathBuf> {
    find_program(name, &std::env::var_os("PATH")?)
}

/// One of the system's own programs that hand a file or an address over to the
/// person's: at its place in the system, or, on Linux, where the search path
/// has it.
fn of_the_system(name: &str) -> PathBuf {
    #[cfg(target_os = "macos")]
    let program = Path::new("/usr/bin").join(name);
    #[cfg(windows)]
    let program = {
        let root = std::env::var_os("SystemRoot").unwrap_or_else(|| "C:\\Windows".into());
        Path::new(&root).join(name)
    };
    #[cfg(all(unix, not(target_os = "macos")))]
    let program = on_path(name).unwrap_or_else(|| Path::new("/usr/bin").join(name));
    program
}

/// `command`, to start in the person's home folder without the variables that
/// look like secrets. The rest stays: the browser or file manager it opens is
/// the person's, and finds its desktop, language and settings there.
fn apart(mut command: Command, variables: impl Iterator<Item = (OsString, OsString)>) -> Command {
    let home = home_folder();
    if home.is_dir() {
        command.current_dir(home);
    }
    for (name, value) in variables {
        if secret(&name, &value) {
            command.env_remove(name);
        }
    }
    command
}

/// The start of a command for the system's own program `name`, to hand a file
/// or an address over with (`of_the_system`, `apart`).
pub(crate) fn system_command(name: &str) -> Command {
    apart(Command::new(of_the_system(name)), std::env::vars_os())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn what_opens_a_file_or_an_address_gets_no_secrets() {
        let variables = [
            ("PATH", "/usr/bin"),
            ("DISPLAY", ":0"),
            ("DATABASE_URL", "postgres://me:secret@localhost/notes"),
            ("GITHUB_TOKEN", "x"),
            ("HTTPS_PROXY", "http://me:secret@proxy.example:8080"),
            ("KASTEN_VAULT", "/home/me/notes"),
            ("LANG", "en_GB.UTF-8"),
            ("STRIPE_KEY", "x"),
        ];
        let command = apart(
            Command::new("/usr/bin/open"),
            variables.map(|(k, v)| (k.into(), v.into())).into_iter(),
        );
        let gone: Vec<_> = command
            .get_envs()
            .map(|(name, value)| (name.to_str().unwrap(), value))
            .collect();
        let secrets = ["DATABASE_URL", "GITHUB_TOKEN", "KASTEN_VAULT", "STRIPE_KEY"];
        assert_eq!(gone, secrets.map(|name| (name, None)));
        assert_eq!(command.get_current_dir(), Some(home_folder().as_path()));
    }
}
