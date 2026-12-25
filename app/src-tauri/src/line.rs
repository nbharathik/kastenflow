//! Whether the computer runs on its battery, and whether its line is paid by
//! what goes over it. Asked before a large piece of work nobody waits for,
//! never on a timer, and answered by the system's own tools.

use std::io::Read as _;
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

/// No answer after this long is none.
const WAIT: Duration = Duration::from_secs(6);

/// What is known; None is "the system does not say".
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct Line {
    pub on_battery: Option<bool>,
    pub metered: Option<bool>,
}

impl Line {
    /// Whether work that brings `bytes` over the line may be done unasked.
    /// Where nothing says what the line costs, only a little goes over it.
    pub fn allows(self, bytes: u64) -> bool {
        const LITTLE: u64 = 50 * 1024 * 1024;
        self.on_battery == Some(false)
            && (bytes == 0
                || match self.metered {
                    Some(metered) => !metered,
                    None => bytes <= LITTLE,
                })
    }
}

/// What `program` prints, when it ends well and in time.
fn said(program: &str, args: &[&str]) -> Option<String> {
    let mut command = Command::new(program);
    command
        .args(args)
        .env("LC_ALL", "C")
        .stdin(Stdio::null())
        .stderr(Stdio::null())
        .stdout(Stdio::piped());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        // No console window flashing up.
        command.creation_flags(0x0800_0000);
    }
    let mut child = command.spawn().ok()?;
    let began = Instant::now();
    let ended = loop {
        match child.try_wait() {
            Ok(Some(status)) => break status.success(),
            Ok(None) if began.elapsed() < WAIT => std::thread::sleep(Duration::from_millis(50)),
            _ => {
                let _ = child.kill();
                let _ = child.wait();
                break false;
            }
        }
    };
    let mut out = String::new();
    child
        .stdout?
        .take(16 * 1024)
        .read_to_string(&mut out)
        .ok()?;
    ended.then_some(out)
}

/// Linux: a battery that is being emptied. A mouse has a battery too, and
/// says that it is a device's.
#[cfg(any(target_os = "linux", test))]
fn battery_in(supplies: &std::path::Path) -> Option<bool> {
    let read = |file: std::path::PathBuf| {
        std::fs::read_to_string(file)
            .map(|text| text.trim().to_owned())
            .unwrap_or_default()
    };
    match std::fs::read_dir(supplies) {
        Ok(found) => Some(found.flatten().any(|supply| {
            let at = supply.path();
            read(at.join("type")) == "Battery"
                && read(at.join("scope")) != "Device"
                && read(at.join("status")) == "Discharging"
        })),
        // A computer that has none has no such folder.
        Err(err) => (err.kind() == std::io::ErrorKind::NotFound).then_some(false),
    }
}

/// Linux, as NetworkManager says it for each device: "yes", "no", or either
/// with "(guessed)". One that costs is enough.
#[cfg(any(target_os = "linux", test))]
fn metered_in(told: &str) -> Option<bool> {
    let words: Vec<&str> = told
        .lines()
        .filter_map(|line| line.rsplit(':').next())
        .map(str::trim)
        .collect();
    if words.iter().any(|word| word.starts_with("yes")) {
        Some(true)
    } else {
        words
            .iter()
            .any(|word| word.starts_with("no"))
            .then_some(false)
    }
}

/// macOS: "Now drawing from 'Battery Power'".
#[cfg(any(target_os = "macos", test))]
fn drawing_from(told: &str) -> Option<bool> {
    let first = told.lines().next()?;
    if first.contains("Battery Power") {
        Some(true)
    } else {
        first.contains("AC Power").then_some(false)
    }
}

/// Windows: a line for the power, and one for what the connection costs.
#[cfg(any(windows, test))]
fn windows_said(told: &str) -> Line {
    let mut lines = told.lines().map(str::trim);
    Line {
        on_battery: match lines.next() {
            Some("Online") => Some(false),
            Some("Offline") => Some(true),
            _ => None,
        },
        metered: match lines.next() {
            Some("Unrestricted") => Some(false),
            Some("Fixed" | "Variable") => Some(true),
            _ => None,
        },
    }
}

#[cfg(target_os = "linux")]
pub fn now() -> Line {
    Line {
        on_battery: battery_in(std::path::Path::new("/sys/class/power_supply")),
        metered: said("nmcli", &["-t", "-f", "GENERAL.METERED", "device", "show"])
            .and_then(|told| metered_in(&told)),
    }
}

#[cfg(target_os = "macos")]
pub fn now() -> Line {
    Line {
        on_battery: said("/usr/bin/pmset", &["-g", "batt"]).and_then(|told| drawing_from(&told)),
        metered: None,
    }
}

#[cfg(windows)]
pub fn now() -> Line {
    const ASK: &str = "Add-Type -AssemblyName System.Windows.Forms; \
        [string][System.Windows.Forms.SystemInformation]::PowerStatus.PowerLineStatus; \
        [string][Windows.Networking.Connectivity.NetworkInformation,Windows.Networking.Connectivity,ContentType=WindowsRuntime]::GetInternetConnectionProfile().GetConnectionCost().NetworkCostType";
    said(
        "powershell.exe",
        &["-NoProfile", "-NonInteractive", "-Command", ASK],
    )
    .map(|told| windows_said(&told))
    .unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn nothing_large_goes_over_a_line_that_costs_or_on_battery() {
        let line = |on_battery, metered| Line {
            on_battery,
            metered,
        };
        let large = 1 << 30;
        assert!(line(Some(false), Some(false)).allows(large));
        assert!(!line(Some(false), Some(true)).allows(1));
        assert!(line(Some(false), Some(true)).allows(0), "reads a file");
        assert!(line(Some(false), None).allows(1024));
        assert!(!line(Some(false), None).allows(large));
        assert!(!line(Some(true), Some(false)).allows(0));
        assert!(!line(None, Some(false)).allows(0));
    }

    #[test]
    fn what_the_systems_say_is_read() {
        assert_eq!(
            metered_in("GENERAL.METERED:no (guessed)\n\nGENERAL.METERED:unknown\n"),
            Some(false)
        );
        assert_eq!(
            metered_in("GENERAL.METERED:no\n\nGENERAL.METERED:yes (guessed)\n"),
            Some(true)
        );
        assert_eq!(metered_in("GENERAL.METERED:unknown\n"), None);
        assert_eq!(
            drawing_from("Now drawing from 'Battery Power'\n -InternalBattery-0"),
            Some(true)
        );
        assert_eq!(drawing_from("Now drawing from 'AC Power'\n"), Some(false));
        let cable = windows_said("Online\r\nUnrestricted\r\n");
        assert_eq!(
            (cable.on_battery, cable.metered),
            (Some(false), Some(false))
        );
        let phone = windows_said("Offline\r\nFixed\r\n");
        assert_eq!((phone.on_battery, phone.metered), (Some(true), Some(true)));
        assert_eq!(windows_said(""), Line::default());
    }

    #[test]
    fn a_battery_counts_while_it_is_emptied_and_a_mouses_does_not() {
        let dir = std::env::temp_dir().join(format!(
            "kasten-line-{}",
            kasten_core::ulid_at(kasten_core::Instant::now().millis)
        ));
        let supply = |name: &str, files: &[(&str, &str)]| {
            std::fs::create_dir_all(dir.join(name)).unwrap();
            for (file, text) in files {
                std::fs::write(dir.join(name).join(file), text).unwrap();
            }
        };
        assert_eq!(battery_in(&dir), Some(false), "no battery at all");
        supply(
            "mouse",
            &[
                ("type", "Battery\n"),
                ("scope", "Device\n"),
                ("status", "Discharging\n"),
            ],
        );
        supply("BAT0", &[("type", "Battery\n"), ("status", "Charging\n")]);
        assert_eq!(battery_in(&dir), Some(false));
        supply("BAT0", &[("status", "Discharging\n")]);
        assert_eq!(battery_in(&dir), Some(true));
        let _ = std::fs::remove_dir_all(dir);
    }
}
