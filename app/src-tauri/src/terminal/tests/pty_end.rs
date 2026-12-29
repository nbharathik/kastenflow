//! Ending a terminal: it takes everything with it, and never hangs.

use std::path::Path;
use std::time::{Duration, Instant};

use super::pty::{Seen, script};
use super::scratch;
use crate::terminal::flow::Out;
use crate::terminal::pty::Terminals;
use crate::terminal::tree::groups_of;

/// The longest any ending may take here, on a slow computer too.
const SOON: Duration = Duration::from_secs(8);

fn quickly(what: &str, work: impl FnOnce()) {
    let began = Instant::now();
    work();
    assert!(began.elapsed() < SOON, "{what} took {:?}", began.elapsed());
}

/// Whether the process whose number is in `file` still runs.
fn runs(file: &Path) -> bool {
    let pid = std::fs::read_to_string(file).unwrap();
    let out = std::process::Command::new("ps")
        .args(["-o", "stat=", "-p", pid.trim()])
        .output()
        .unwrap();
    let state = String::from_utf8_lossy(&out.stdout).trim().to_owned();
    !state.is_empty() && !state.starts_with('Z')
}

fn gone(file: &Path) {
    let began = Instant::now();
    while runs(file) {
        assert!(began.elapsed() < SOON, "it still runs");
        std::thread::sleep(Duration::from_millis(20));
    }
}

#[test]
fn closing_ends_the_program_and_what_it_started() {
    let dir = scratch("end-tree");
    let spec = script(&dir, "sleep 600 & echo $! > helper; echo on; wait");
    let mut seen = Seen::open(&Terminals::default(), &spec);
    seen.until("on");
    assert!(runs(&dir.join("helper")) && seen.all.busy(&seen.id));
    quickly("closing", || seen.all.close(&seen.id));
    // Its end was dealt with before closing came back.
    assert!(seen.ends.try_recv().is_ok());
    assert_eq!(seen.last(), None);
    gone(&dir.join("helper"));
    quickly("closing it again", || seen.all.close(&seen.id));
    quickly("closing nothing", || seen.all.close("t99"));
}

#[test]
fn a_program_that_does_not_want_to_end_is_ended() {
    let dir = scratch("end-stubborn");
    let spec = script(
        &dir,
        "trap '' HUP TERM INT; echo $$ > me; echo on; while :; do sleep 1; done",
    );
    let mut seen = Seen::open(&Terminals::default(), &spec);
    seen.until("on");
    quickly("closing", || seen.all.close(&seen.id));
    gone(&dir.join("me"));
}

#[test]
fn closing_while_the_page_is_behind_does_not_hang() {
    let dir = scratch("end-paused");
    let spec = script(
        &dir,
        "echo $$ > me; while :; do echo aaaaaaaaaaaaaaaaaaaaaaaaaa; done",
    );
    let seen = Seen::open(&Terminals::default(), &spec);
    // Nothing is acknowledged, so the program soon waits on its own output.
    std::thread::sleep(Duration::from_millis(700));
    quickly("closing", || seen.all.close(&seen.id));
    gone(&dir.join("me"));
    let got: usize = seen
        .out
        .try_iter()
        .map(|o| if let Out::Bytes(b) = o { b.len() } else { 0 })
        .sum();
    assert!(
        got < 3 * 1024 * 1024,
        "{got} bytes were kept for a page that is away"
    );
}

#[test]
fn a_program_that_does_not_listen_holds_nobody_up() {
    let dir = scratch("end-deaf");
    let spec = script(&dir, "stty raw -echo; echo on; sleep 600");
    let mut seen = Seen::open(&Terminals::default(), &spec);
    seen.until("on");
    quickly("typing and closing", || {
        seen.all.write(&seen.id, &vec![b'x'; 2_000_000]).unwrap();
        seen.all.resize(&seen.id, 90, 30).unwrap();
        seen.all.close(&seen.id);
    });
}

#[test]
fn a_program_killed_from_outside_ends_without_a_code() {
    let dir = scratch("end-killed");
    let spec = script(&dir, "echo last words; kill -9 $$");
    let mut seen = Seen::open(&Terminals::default(), &spec);
    assert_eq!(seen.finish(), None);
    assert!(seen.said().contains("last words"));
}

#[test]
fn what_an_agent_left_running_goes_and_does_not_hold_the_end_up() {
    let dir = scratch("end-left");
    let spec = script(&dir, "(trap '' HUP; sleep 600) & echo $! > helper; exit 4");
    let mut seen = Seen::open(&Terminals::default(), &spec);
    quickly("the end", || {
        assert_eq!(seen.last(), Some(4));
    });
    gone(&dir.join("helper"));
}

#[test]
fn everything_ends_with_the_app_and_nothing_starts_after() {
    let all = Terminals::default();
    let one = script(&scratch("end-all-a"), "echo on; sleep 600");
    let two = script(
        &scratch("end-all-b"),
        "trap '' HUP; echo on; sleep 600; sleep 600",
    );
    let (mut one, mut two) = (Seen::open(&all, &one), Seen::open(&all, &two));
    one.until("on");
    two.until("on");
    quickly("ending all", || all.shut_down());
    assert!(one.ends.try_recv().is_ok() && two.ends.try_recv().is_ok());
    let late = script(&scratch("end-all-c"), "echo on; sleep 600");
    quickly("a late one", || {
        let late = Seen::open(&all, &late);
        assert!(late.ends.try_recv().is_ok());
    });
}

#[test]
fn the_groups_of_a_family_and_its_terminal_are_found() {
    let listed = "  1   0   1 ?\n 50   1  50 ?\n100  50 100 pts/4\n101 100 101 pts/4\n102 101 102 ?\n103   1 103 pts/4\n104   1 104 pts/40\nnonsense\n";
    let mut groups = groups_of(listed, 100, Some("pts/4"));
    groups.sort_unstable();
    assert_eq!(groups, [100, 101, 102, 103]);
    assert_eq!(groups_of("", 100, None), Vec::<u32>::new());
}
