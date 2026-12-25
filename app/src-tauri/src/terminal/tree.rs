//! Ending a terminal's program and everything it started. First it is told
//! that its terminal closes, as any terminal does, so an agent can stop what
//! it runs; what is left a moment later is ended. Elsewhere than on Windows a
//! shell gives each job a process group of its own, and an agent may give its
//! commands a session of their own, so the groups are looked up first.

use std::path::PathBuf;
use std::time::Duration;

/// How long the programs have to end by themselves.
#[cfg(unix)]
const GRACE: Duration = Duration::from_secs(1);
#[cfg(windows)]
const GRACE: Duration = Duration::ZERO;

/// A program to end: its process number and its terminal.
// Windows ends a program's whole tree by its number alone.
#[cfg_attr(windows, allow(dead_code))]
pub struct Target {
    pub pid: u32,
    pub tty: Option<PathBuf>,
    /// The process group in the foreground.
    pub front: Option<u32>,
}

/// Ends `targets` with what they started. `gone` waits at most the time given
/// and says whether the programs themselves have ended.
#[cfg(unix)]
pub fn end(targets: &[Target], gone: impl FnOnce(Duration) -> bool) {
    use crate::plugins::latex::proc::signal_groups;

    if targets.is_empty() {
        return;
    }
    let listed = list();
    let mut groups: Vec<u32> = targets
        .iter()
        .flat_map(|t| {
            let tty = t.tty.as_ref().map(|p| p.to_string_lossy().into_owned());
            let tty = tty.as_deref().and_then(|t| t.strip_prefix("/dev/"));
            let mut groups = groups_of(&listed, t.pid, tty);
            groups.extend([Some(t.pid), t.front].into_iter().flatten());
            groups
        })
        .filter(|group| *group > 1)
        .collect();
    groups.sort_unstable();
    groups.dedup();
    signal_groups(&groups, "HUP");
    gone(GRACE);
    signal_groups(&groups, "KILL");
}

#[cfg(windows)]
pub fn end(targets: &[Target], gone: impl FnOnce(Duration) -> bool) {
    let pids: Vec<u32> = targets.iter().map(|t| t.pid).collect();
    crate::plugins::latex::proc::kill_pids(&pids);
    gone(GRACE);
}

/// Every process as `pid ppid pgid tty` lines; empty when `ps` is not there.
#[cfg(unix)]
fn list() -> String {
    let program = ["/bin/ps", "/usr/bin/ps"]
        .into_iter()
        .find(|p| std::path::Path::new(p).is_file());
    program
        .and_then(|program| {
            std::process::Command::new(program)
                .args(["-A", "-o", "pid=,ppid=,pgid=,tty="])
                .stdin(std::process::Stdio::null())
                .output()
                .ok()
        })
        .map(|out| String::from_utf8_lossy(&out.stdout).into_owned())
        .unwrap_or_default()
}

/// The process groups of what `pid` started, and of what runs on its terminal.
#[cfg(unix)]
pub fn groups_of(listed: &str, pid: u32, tty: Option<&str>) -> Vec<u32> {
    let rows: Vec<(u32, u32, u32, &str)> = listed
        .lines()
        .filter_map(|line| {
            let mut parts = line.split_whitespace();
            let mut number = || parts.next()?.parse().ok();
            let (pid, parent, group) = (number()?, number()?, number()?);
            Some((pid, parent, group, parts.next().unwrap_or_default()))
        })
        .collect();
    let mut family = vec![pid];
    let mut at = 0;
    while let Some(parent) = family.get(at).copied() {
        at += 1;
        for row in &rows {
            if row.1 == parent && !family.contains(&row.0) {
                family.push(row.0);
            }
        }
    }
    rows.iter()
        .filter(|row| family.contains(&row.0) || tty == Some(row.3))
        .map(|row| row.2)
        .collect()
}
