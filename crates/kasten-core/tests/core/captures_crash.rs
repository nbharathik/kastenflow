//! A program killed while it takes captures into the journal: each line is in
//! the day's page afterwards, and the vault and its history still work.

use std::fs;
use std::io::{BufRead, BufReader, Write};
use std::path::PathBuf;
use std::process::{Command, Stdio};

use crate::captures::{DAY, PAGE, capture, open, put, read};

use kasten_core::{Instant, Kasten};

/// How many captures the writer below takes in, one after the other.
const MANY: usize = 60;
const TAKING: &str = "kasten-captures: taking in";

#[test]
#[ignore = "a child process of a_crash_loses_no_line"]
fn taking_in_child() {
    let Ok(root) = std::env::var("KASTEN_TEST_VAULT") else {
        return;
    };
    let root = PathBuf::from(root);
    let k = Kasten::open(&root).unwrap();
    println!("\n{TAKING}");
    std::io::stdout().flush().unwrap();
    for i in 0..MANY {
        let name = format!("{i}.md");
        fs::rename(
            root.join("waiting").join(&name),
            root.join("inbox/web").join(&name),
        )
        .unwrap();
        k.take_in_captures(Instant::now()).unwrap();
    }
}

#[test]
fn a_crash_loses_no_line() {
    for kill in 0..6_u64 {
        let (t, k) = open();
        let root = t.vault.root();
        drop(k);
        fs::create_dir_all(root.join("inbox/web")).unwrap();
        for i in 0..MANY {
            let text = capture(
                &format!("01X{i}"),
                "2026-10-07T08:00:00Z",
                DAY,
                &format!("Line {i}."),
            );
            put(root, &format!("waiting/{i}.md"), &text);
        }
        let mut child = Command::new(std::env::current_exe().unwrap())
            .args([
                "--exact",
                "captures_crash::taking_in_child",
                "--ignored",
                "--nocapture",
            ])
            .env("KASTEN_TEST_VAULT", root)
            .stdout(Stdio::piped())
            .spawn()
            .unwrap();
        let mut output = BufReader::new(child.stdout.take().unwrap()).lines();
        assert!(output.any(|line| line.is_ok_and(|line| line.trim() == TAKING)));
        std::thread::sleep(std::time::Duration::from_millis(30 + kill * 47));
        child.kill().unwrap();
        child.wait().unwrap();
        drop(output);

        let k = Kasten::open(root).unwrap();
        for i in 0..MANY {
            let waiting = root.join(format!("waiting/{i}.md"));
            if waiting.exists() {
                fs::rename(&waiting, root.join(format!("inbox/web/{i}.md"))).unwrap();
            }
        }
        // The lock of git that a killed writer left is cleared after a moment.
        std::thread::sleep(std::time::Duration::from_millis(300));
        k.take_in_captures(Instant::now()).unwrap();
        let page = read(root, PAGE);
        for i in 0..MANY {
            let times = page.lines().filter(|l| *l == format!("Line {i}.")).count();
            // One that was being taken in may stand there twice, never nowhere.
            assert!(
                (1..=2).contains(&times),
                "kill {kill}: line {i} {times} times"
            );
        }
        let all = page.lines().filter(|l| l.starts_with("Line")).count();
        assert!(all <= MANY + 1, "kill {kill}: {all} lines");
        assert_eq!(fs::read_dir(root.join("inbox/web")).unwrap().count(), 0);
        k.commit_external().unwrap();
        assert!(k.dirty().unwrap().is_empty());
    }
}
