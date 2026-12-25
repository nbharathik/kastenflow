//! One browser for one picture of a smart page: started for it, given a folder
//! of its own, and gone after it. The page's code is a stranger's, so every
//! way out is closed here as well as in the page's own policy.
//!
//! It is not the browser that draws slides: that one is kept running, listens
//! for its driver, and may be started without its sandbox where a person says
//! so. This one has no door to listen at and never runs without its sandbox.

use std::ffi::OsString;
use std::fs::{self, File};
use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

use slides_render::private::{create_private, random_hex, running_as_root, write_new};

use crate::decks::render::browser_pretended_missing;

/// The longest one start of the browser takes.
pub(super) const ONCE: Duration = Duration::from_secs(12);
/// The most a picture or what the browser says may hold.
const MOST: u64 = 24 * 1024 * 1024;
const LOOK: Duration = Duration::from_millis(20);

/// Why there is no picture.
#[derive(Debug, PartialEq)]
pub(super) enum Stopped {
    /// The page's code did not come to an end.
    Loops,
    /// The page tried to lead itself to another address.
    Left,
    /// Nobody waits for the picture any more.
    Withdrawn,
    /// It could not be drawn here, with the reason.
    Cannot(String),
}

pub(super) struct Shown {
    pub png: Vec<u8>,
    /// The text of the page around the smart page, when it was done.
    pub dom: String,
}

fn cannot(words: impl Into<String>) -> Stopped {
    Stopped::Cannot(words.into())
}

/// The browser to draw with, or why this computer cannot draw a smart page.
pub(super) fn program() -> Result<PathBuf, Stopped> {
    if browser_pretended_missing() {
        return Err(cannot(NO_BROWSER));
    }
    if running_as_root() {
        return Err(cannot(
            "This program runs as the administrator (root), where a browser does not start its sandbox, and a smart page's code is never run without it. Run it as an ordinary user to get a picture.",
        ));
    }
    slides_render::find_browser().map_err(|_| cannot(NO_BROWSER))
}

const NO_BROWSER: &str = "Drawing a smart page needs Chrome, Chromium or Edge on this computer, and none was found. KastenFlow does not install a browser.";

/// A folder for one start of the browser, removed with everything in it.
struct Folder(PathBuf);

impl Folder {
    fn new() -> std::io::Result<Folder> {
        let path = std::env::temp_dir().join(format!("kastenflow-picture-{}", random_hex(12)));
        create_private(&path)?;
        Ok(Folder(path))
    }

    fn file(&self, name: &str) -> PathBuf {
        self.0.join(name)
    }
}

impl Drop for Folder {
    fn drop(&mut self) {
        // The browser's helpers may still be letting go of a file.
        for _ in 0..20 {
            match fs::remove_dir_all(&self.0) {
                Err(err) if err.kind() != std::io::ErrorKind::NotFound => {
                    std::thread::sleep(Duration::from_millis(50));
                }
                _ => return,
            }
        }
    }
}

/// The browser, stopped for certain when it goes out of use.
struct Running(Child);

impl Drop for Running {
    fn drop(&mut self) {
        let _ = self.0.kill();
        let _ = self.0.wait();
    }
}

/// The preferences the browser starts with: a peer connection may use only a
/// proxy, and there is none, so it finds no way to anywhere.
const PREFERENCES: &str = r#"{"webrtc":{"ip_handling_policy":"disable_non_proxied_udp","multiple_routes_enabled":false,"nonproxied_udp_enabled":false}}"#;

/// How the browser is started. `--no-sandbox` and its kin are not here, and
/// nothing adds them.
fn arguments(folder: &Path, (width, height): (u32, u32)) -> Vec<OsString> {
    let mut all: Vec<OsString> = [
        "--headless",
        "--disable-gpu",
        "--hide-scrollbars",
        "--mute-audio",
        "--no-first-run",
        "--no-default-browser-check",
        // No network: no proxy to ask, and every name and address leads nowhere.
        "--no-proxy-server",
        "--host-resolver-rules=MAP * ~NOTFOUND",
        "--webrtc-ip-handling-policy=disable_non_proxied_udp",
        "--force-webrtc-ip-handling-policy=disable_non_proxied_udp",
        "--disable-background-networking",
        "--disable-component-update",
        "--disable-default-apps",
        "--disable-domain-reliability",
        "--disable-sync",
        "--no-pings",
        "--disable-features=MediaRouter,OptimizationHints,Translate",
        "--disable-extensions",
        "--disable-breakpad",
        "--disable-dev-shm-usage",
        // Nothing of the person's: not their keys, not their settings.
        "--password-store=basic",
        "--use-mock-keychain",
        "--js-flags=--max-old-space-size=512",
        "--enable-logging=stderr",
        "--dump-dom",
    ]
    .iter()
    .map(OsString::from)
    .collect();
    let path = |start: &str, name: &str| {
        let mut one = OsString::from(start);
        one.push(folder.join(name));
        one
    };
    all.push(path("--user-data-dir=", "profile"));
    all.push(path("--screenshot=", "page.png"));
    all.push(format!("--window-size={width},{height}").into());
    all.push(path("", "page.html"));
    all
}

/// What the browser is told of this computer: where its own parts are, and an
/// empty home. No name, key or setting of the person's goes along.
fn environment(command: &mut Command, folder: &Path) {
    command.env_clear();
    for name in [
        "LANG",
        "LD_LIBRARY_PATH",
        "FONTCONFIG_FILE",
        "FONTCONFIG_PATH",
        "SystemRoot",
        "SystemDrive",
        "windir",
        "ProgramFiles",
        "ProgramFiles(x86)",
        "ProgramData",
    ] {
        if let Some(value) = std::env::var_os(name) {
            command.env(name, value);
        }
    }
    if cfg!(unix) {
        command.env("PATH", "/usr/bin:/bin");
    }
    for home in [
        "HOME",
        "TMPDIR",
        "TEMP",
        "TMP",
        "USERPROFILE",
        "LOCALAPPDATA",
        "APPDATA",
    ] {
        command.env(home, folder);
    }
}

/// Whether something between this program and the browser (a script that
/// starts it, as some systems have) switched its sandbox off.
#[cfg(target_os = "linux")]
fn unsandboxed(child: &Child) -> bool {
    fs::read(format!("/proc/{}/cmdline", child.id())).is_ok_and(|line| {
        line.split(|b| *b == 0).any(|arg| {
            [
                &b"--no-sandbox"[..],
                b"--disable-namespace-sandbox",
                b"--disable-seccomp-filter-sandbox",
                b"--single-process",
                b"--no-zygote",
            ]
            .contains(&arg)
        })
    })
}

#[cfg(not(target_os = "linux"))]
fn unsandboxed(_: &Child) -> bool {
    false
}

fn size(path: &Path) -> u64 {
    fs::metadata(path).map_or(0, |m| m.len())
}

/// The file at `path`, up to the most one may hold.
fn read(path: &Path) -> Vec<u8> {
    let mut out = Vec::new();
    if let Ok(file) = File::open(path) {
        let _ = file.take(MOST).read_to_end(&mut out);
    }
    out
}

/// What the browser said while it could not start, in a sentence for the person.
fn not_started(said: &str) -> Stopped {
    let low = said.to_lowercase();
    if low.contains("no usable sandbox") || low.contains("sandbox") {
        return cannot(
            "The browser's sandbox could not start on this computer, and a smart page's code is never run without it.",
        );
    }
    cannot("The browser started but gave back no picture.")
}

/// Shows `html` in a browser of its own and gives back the picture and the
/// text it ended with. It takes no longer than `ONCE`, nor beyond `until`.
pub(super) fn show(
    program: &Path,
    html: &str,
    window: (u32, u32),
    until: Instant,
    cancel: Option<&AtomicBool>,
) -> Result<Shown, Stopped> {
    let no_folder = |_| cannot("The folder to draw the page in could not be made.");
    let folder = Folder::new().map_err(no_folder)?;
    let profile = folder.file("profile");
    create_private(&profile).map_err(no_folder)?;
    create_private(&profile.join("Default")).map_err(no_folder)?;
    write_new(&profile.join("Default/Preferences"), PREFERENCES.as_bytes()).map_err(no_folder)?;
    write_new(&folder.file("page.html"), html.as_bytes()).map_err(no_folder)?;
    let (dom, said) = (folder.file("dom.txt"), folder.file("said.txt"));
    let mut command = Command::new(program);
    command
        .args(arguments(&folder.0, window))
        .current_dir(&folder.0)
        .stdin(Stdio::null())
        // Into files, not pipes: a helper that outlives the browser cannot keep this program waiting.
        .stdout(File::create(&dom).map_err(no_folder)?)
        .stderr(File::create(&said).map_err(no_folder)?);
    environment(&mut command, &folder.0);
    let until = until.min(Instant::now() + ONCE);
    let mut running = Running(
        command
            .spawn()
            .map_err(|_| cannot("The browser could not be started."))?,
    );
    let ended = loop {
        if unsandboxed(&running.0) {
            return Err(cannot(
                "The browser on this computer is set to start without its sandbox, and a smart page's code is never run that way.",
            ));
        }
        match running.0.try_wait() {
            Ok(Some(_)) => break true,
            Ok(None) => {}
            Err(_) => break false,
        }
        if cancel.is_some_and(|flag| flag.load(Ordering::SeqCst)) {
            return Err(Stopped::Withdrawn);
        }
        if [&dom, &said, &folder.file("page.png")]
            .iter()
            .any(|file| size(file) > MOST)
        {
            return Err(cannot("The page made more than a picture can hold."));
        }
        if Instant::now() >= until {
            break false;
        }
        std::thread::sleep(LOOK);
    };
    drop(running);
    let said = String::from_utf8_lossy(&read(&said)).into_owned();
    if !ended {
        // The page around the smart page says so just before the smart page's code starts.
        return Err(if said.contains("kf-ready") {
            Stopped::Loops
        } else {
            cannot("The browser took too long to start. Ask again in a moment.")
        });
    }
    let png = read(&folder.file("page.png"));
    let dom = String::from_utf8_lossy(&read(&dom)).into_owned();
    if !png.starts_with(b"\x89PNG") || dom.is_empty() {
        return Err(not_started(&said));
    }
    Ok(Shown { png, dom })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_browser_is_never_told_to_drop_its_sandbox_and_always_to_have_no_network() {
        let all: Vec<String> = arguments(Path::new("/x"), (900, 700))
            .into_iter()
            .map(|a| a.into_string().unwrap())
            .collect();
        assert!(!all.iter().any(|a| a.contains("sandbox")), "{all:?}");
        for needed in [
            "--no-proxy-server",
            "--host-resolver-rules=MAP * ~NOTFOUND",
            "--webrtc-ip-handling-policy=disable_non_proxied_udp",
        ] {
            assert!(all.iter().any(|a| a == needed), "{needed}");
        }
        // Nothing listens for a driver.
        assert!(!all.iter().any(|a| a.contains("remote-debugging")));
    }

    #[test]
    fn a_folder_goes_away_with_everything_in_it() {
        let folder = Folder::new().unwrap();
        let path = folder.0.clone();
        fs::create_dir(path.join("in")).unwrap();
        fs::write(path.join("in/file"), "x").unwrap();
        drop(folder);
        assert!(!path.exists());
    }
}
