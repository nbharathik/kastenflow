//! What goes through a terminal: output, typing, its size, its environment.

use std::path::Path;
use std::sync::mpsc::{Receiver, channel};
use std::time::{Duration, Instant};

use super::scratch;
use crate::terminal::flow::{BEHIND, PIECE};
use crate::terminal::pty::{Out, Spec, Terminals};

const LONG: Duration = Duration::from_secs(30);

pub fn script(dir: &Path, text: &str) -> Spec {
    let file = dir.join("agent.sh");
    std::fs::write(&file, text).unwrap();
    Spec {
        program: "/bin/sh".into(),
        args: vec![file.to_string_lossy().into_owned()],
        cwd: dir.to_owned(),
        env: vec![("PATH".into(), "/usr/bin:/bin".into())],
        shell: false,
    }
}

/// A terminal whose output is acknowledged as it is read here.
pub struct Seen {
    pub all: Terminals,
    pub id: String,
    pub out: Receiver<Out>,
    pub ends: Receiver<()>,
    pub text: Vec<u8>,
}

impl Seen {
    pub fn open(all: &Terminals, spec: &Spec) -> Seen {
        let ((tx, out), (end, ends)) = (channel(), channel());
        let sink = move |o| {
            let _ = tx.send(o);
        };
        let on_end = move || {
            let _ = end.send(());
        };
        let id = all.open(spec, 80, 24, sink, on_end).unwrap();
        Seen {
            all: all.clone(),
            id,
            out,
            ends,
            text: Vec::new(),
        }
    }

    pub fn until(&mut self, words: &str) {
        let began = Instant::now();
        while !String::from_utf8_lossy(&self.text).contains(words) {
            assert!(
                began.elapsed() < LONG,
                "{:?}",
                String::from_utf8_lossy(&self.text)
            );
            match self.out.recv_timeout(Duration::from_millis(100)) {
                Ok(Out::Bytes(bytes)) => {
                    self.all.ack(&self.id, bytes.len());
                    self.text.extend(bytes);
                }
                Ok(Out::Exit(code)) => panic!("it ended with {code:?} before {words:?}"),
                Err(_) => {}
            }
        }
    }

    /// Everything up to the end, and the code that comes with it.
    pub fn last(&mut self) -> Option<i32> {
        loop {
            match self.out.recv_timeout(LONG).expect("it never ended") {
                Out::Bytes(bytes) => {
                    self.all.ack(&self.id, bytes.len());
                    self.text.extend(bytes);
                }
                Out::Exit(code) => {
                    assert!(self.out.recv_timeout(LONG).is_err(), "more after the end");
                    return code;
                }
            }
        }
    }

    /// `last`, and somebody is told that it ended, once.
    pub fn finish(&mut self) -> Option<i32> {
        let code = self.last();
        self.ends.recv_timeout(LONG).expect("nobody was told");
        assert!(self.ends.recv_timeout(LONG).is_err(), "told twice");
        code
    }

    pub fn said(&self) -> String {
        String::from_utf8_lossy(&self.text).into_owned()
    }
}

#[test]
fn a_flood_arrives_whole_and_in_order_while_the_page_lags_behind() {
    let dir = scratch("flood");
    // 1,000,000 lines of 10 characters and the terminal's line end.
    let spec = script(&dir, "seq -f %010.0f 0 999999");
    let all = Terminals::default();
    let mut seen = Seen::open(&all, &spec);
    std::thread::sleep(Duration::from_millis(600));
    let mut owed = 0;
    let mut most = 0;
    let code = loop {
        match seen.out.recv_timeout(Duration::from_millis(100)) {
            Ok(Out::Bytes(bytes)) => {
                assert!(bytes.len() <= PIECE);
                owed += bytes.len();
                most = most.max(owed);
                seen.text.extend(bytes);
            }
            Ok(Out::Exit(code)) => break code,
            Err(_) => {
                // Only now that nothing more comes is anything acknowledged.
                all.ack(&seen.id, owed);
                owed = 0;
            }
        }
    };
    assert_eq!(code, Some(0));
    assert!((BEHIND..BEHIND + 4 * PIECE).contains(&most), "{most}");
    let lines = seen.said();
    for (n, line) in lines.lines().enumerate() {
        assert_eq!(line, format!("{n:010}"));
    }
    assert_eq!(seen.text.len(), 12_000_000);
}

#[test]
fn what_is_typed_reaches_the_program_and_its_code_comes_back() {
    let dir = scratch("typed");
    let spec = script(
        &dir,
        "printf 'name? '; read name; echo \"hello $name\"; exit 7",
    );
    let mut seen = Seen::open(&Terminals::default(), &spec);
    seen.until("name? ");
    seen.all.write(&seen.id, b"ada\r").unwrap();
    assert_eq!(seen.finish(), Some(7));
    assert!(seen.said().contains("hello ada"));
    // It is over: typing says so, the rest does nothing.
    assert!(
        seen.all
            .write(&seen.id, b"x")
            .unwrap_err()
            .contains("ended")
    );
    seen.all.resize(&seen.id, 10, 10).unwrap();
    assert!(!seen.all.busy(&seen.id));
}

#[test]
fn the_program_sees_the_size_and_a_new_one() {
    let dir = scratch("size");
    let spec = script(&dir, "stty size; read x; stty size; read x; stty size");
    let mut seen = Seen::open(&Terminals::default(), &spec);
    seen.until("24 80");
    seen.all.resize(&seen.id, 132, 50).unwrap();
    seen.all.write(&seen.id, b"\r").unwrap();
    seen.until("50 132");
    // A pane that is folded away, or one measured wrong, is kept within reason.
    seen.all.resize(&seen.id, 0, 60000).unwrap();
    seen.all.write(&seen.id, b"\r").unwrap();
    assert_eq!(seen.finish(), Some(0));
    assert!(seen.said().contains("1000 2"), "{}", seen.said());
}

#[test]
fn letters_split_between_two_reads_come_whole() {
    let dir = scratch("letters");
    // The two bytes of one letter, with a pause between them.
    let spec = script(&dir, "printf 'gr\\303'; sleep 0.2; printf '\\274n\\n'");
    let mut seen = Seen::open(&Terminals::default(), &spec);
    assert_eq!(seen.finish(), Some(0));
    // The end of the input can be echoed as one more line end, after what the program wrote.
    assert_eq!(seen.said().trim_end(), "gr\u{fc}n");
}

#[test]
fn two_terminals_run_beside_each_other() {
    let all = Terminals::default();
    let one = script(&scratch("two-a"), "read x; echo \"one $x\"; exit 1");
    let two = script(&scratch("two-b"), "read x; echo \"two $x\"; exit 2");
    let (mut one, mut two) = (Seen::open(&all, &one), Seen::open(&all, &two));
    assert_ne!(one.id, two.id);
    all.write(&two.id, b"b\r").unwrap();
    assert_eq!(two.finish(), Some(2));
    all.write(&one.id, b"a\r").unwrap();
    assert_eq!(one.finish(), Some(1));
    assert!(one.said().contains("one a") && two.said().contains("two b"));
}

#[test]
fn the_program_gets_the_environment_it_is_given_and_nothing_else() {
    let dir = scratch("env-child");
    let mut spec = script(&dir, "env");
    let worker = crate::terminal::env::Worker {
        client: "claude-code",
        session: "s-1",
        copy_of: None,
    };
    let held = [
        ("HOME", "/people/ada"),
        ("KASTEN_MCP_TOKEN", "hidden"),
        ("OPENAI_API_KEY", "hidden"),
        ("MY_PASSWORD", "hidden"),
    ];
    let held = held.iter().map(|(k, v)| (k.into(), v.into())).collect();
    let path = ["/usr/bin".into(), "/bin".into()];
    spec.env = crate::terminal::env::build(held, &dir, &path, Some(&worker));
    let mut seen = Seen::open(&Terminals::default(), &spec);
    assert_eq!(seen.finish(), Some(0));
    let said = seen.said();
    let mut ours: Vec<&str> = said
        .lines()
        .filter_map(|line| line.split('=').next())
        .filter(|name| crate::plugins::latex::proc::sensitive(name))
        .collect();
    ours.sort_unstable();
    assert_eq!(ours, ["KASTEN_AGENT", "KASTEN_SESSION", "KASTEN_VAULT"]);
    assert!(
        !said.contains("hidden") && !said.contains("CARGO"),
        "{said}"
    );
}

#[test]
fn a_shell_is_busy_only_while_something_runs_in_it() {
    let dir = scratch("busy");
    let mut spec = script(&dir, "");
    spec.args = vec!["-i".into()];
    spec.shell = true;
    spec.env.push(("PS1".into(), "ready> ".into()));
    let mut seen = Seen::open(&Terminals::default(), &spec);
    seen.until("ready> ");
    let settles = |busy: bool| {
        let began = Instant::now();
        while seen.all.busy(&seen.id) != busy {
            assert!(began.elapsed() < LONG, "busy stays {}", !busy);
            std::thread::sleep(Duration::from_millis(20));
        }
    };
    settles(false);
    seen.all.write(&seen.id, b"sleep 600\r").unwrap();
    settles(true);
    seen.all.write(&seen.id, b"\x03").unwrap();
    settles(false);
    seen.all.close(&seen.id);
    assert!(!seen.all.busy(&seen.id));
}

#[test]
fn a_program_that_is_not_there_says_so_and_leaves_no_terminal() {
    let dir = scratch("absent");
    let mut spec = script(&dir, "");
    spec.program = dir.join("gone");
    let all = Terminals::default();
    let problem = all.open(&spec, 80, 24, |_| {}, || {}).unwrap_err();
    assert!(
        problem.starts_with("The terminal could not start"),
        "{problem}"
    );
    spec.program = "/bin/sh".into();
    spec.cwd = dir.join("gone");
    assert!(all.open(&spec, 80, 24, |_| {}, || {}).is_err());
}
