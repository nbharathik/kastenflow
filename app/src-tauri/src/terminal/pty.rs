//! The terminals that run: each a program on a pseudo terminal of its own
//! (ConPTY on Windows). Four threads serve one: the reader takes what the
//! program prints, the sender hands it to the page in pieces (`flow`), the
//! writer types into the program (which may not be listening just then), and
//! the waiter sees it end. The waiter closes the terminal, never the reader:
//! Windows ends a terminal's output only once it is closed, and closes it only
//! while somebody goes on reading.

use std::collections::BTreeMap;
use std::ffi::OsString;
use std::io::{Read, Write};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::mpsc::{self, Receiver, Sender};
use std::sync::{Arc, Condvar, Mutex, MutexGuard};
use std::time::Duration;

use portable_pty::{Child, CommandBuilder, MasterPty, PtySize, native_pty_system};

use super::flow::Flow;
pub use super::flow::Out;
use super::tree;
use crate::plugins::latex::proc::end_left_running;

/// How long it must be quiet, once the program has ended, for its last output to be over.
const DRAIN: Duration = Duration::from_millis(1500);
/// How long what an agent left running has to end by itself.
const LEFT: Duration = Duration::from_secs(2);
/// How long the page is waited for to take the end in.
const TELL: Duration = Duration::from_secs(3);
/// How long closing waits for the end to be dealt with (its session goes into history).
const SETTLE: Duration = Duration::from_secs(10);

/// Everything needed to start a program on a terminal.
#[derive(Debug, Clone)]
pub struct Spec {
    /// Its whole path.
    pub program: PathBuf,
    pub args: Vec<String>,
    pub cwd: PathBuf,
    /// The whole environment: nothing else is inherited.
    pub env: Vec<(OsString, OsString)>,
    /// A shell, which is idle while nothing runs in it.
    pub shell: bool,
}

struct Running {
    flow: Flow,
    /// Gone once the program has ended.
    keys: Mutex<Option<Sender<Vec<u8>>>>,
    master: Mutex<Option<Box<dyn MasterPty + Send>>>,
    pid: Option<u32>,
    shell: bool,
    closing: AtomicBool,
    ended: AtomicBool,
}

#[derive(Default)]
struct All {
    by_id: Mutex<BTreeMap<String, Arc<Running>>>,
    fewer: Condvar,
    count: AtomicU64,
    shut: AtomicBool,
}

/// The terminals by id.
#[derive(Clone, Default)]
pub struct Terminals {
    all: Arc<All>,
}

fn held<T>(slot: &Mutex<T>) -> MutexGuard<'_, T> {
    slot.lock().unwrap_or_else(|e| e.into_inner())
}

fn size(cols: u16, rows: u16) -> PtySize {
    PtySize {
        cols: cols.clamp(2, 1000),
        rows: rows.clamp(2, 1000),
        pixel_width: 0,
        pixel_height: 0,
    }
}

fn thread(name: &str, work: impl FnOnce() + Send + 'static) -> Result<(), String> {
    std::thread::Builder::new()
        .name(format!("kasten-terminal-{name}"))
        .stack_size(crate::STACK_BYTES)
        .spawn(work)
        .map(|_| ())
        .map_err(|e| format!("The terminal could not start: {e}"))
}

impl Terminals {
    /// Starts `spec`. `sink` gets its output and, last, its end; `on_end` runs
    /// after that, once, whichever way it ended. Answers the terminal's id.
    pub fn open(
        &self,
        spec: &Spec,
        cols: u16,
        rows: u16,
        mut sink: impl FnMut(Out) + Send + 'static,
        on_end: impl FnOnce() + Send + 'static,
    ) -> Result<String, String> {
        let failed = |e: &dyn std::fmt::Display| format!("The terminal could not start: {e}");
        if !spec.cwd.is_dir() {
            return Err(failed(&format!(
                "there is no folder {}",
                spec.cwd.display()
            )));
        }
        let pair = native_pty_system()
            .openpty(size(cols, rows))
            .map_err(|e| failed(&e))?;
        let reader = pair.master.try_clone_reader().map_err(|e| failed(&e))?;
        let writer = pair.master.take_writer().map_err(|e| failed(&e))?;
        let mut command = CommandBuilder::new(&spec.program);
        command.args(&spec.args);
        command.cwd(&spec.cwd);
        command.env_clear();
        for (name, value) in &spec.env {
            command.env(name, value);
        }
        let child = pair.slave.spawn_command(command).map_err(|e| failed(&e))?;
        // Held any longer, the terminal would never come to its end.
        drop(pair.slave);

        let (keys, typed) = mpsc::channel();
        let running = Arc::new(Running {
            flow: Flow::default(),
            keys: Mutex::new(Some(keys)),
            master: Mutex::new(Some(pair.master)),
            pid: child.process_id(),
            shell: spec.shell,
            closing: AtomicBool::new(false),
            ended: AtomicBool::new(false),
        });
        let id = self.add(&running);
        let (read, sent) = (Arc::clone(&running), Arc::clone(&running));
        let (all, waited, name) = (Arc::clone(&self.all), Arc::clone(&running), id.clone());
        let started = thread("read", move || pump(reader, &read.flow))
            .and_then(|()| thread("write", move || type_in(writer, &typed)))
            .and_then(|()| {
                thread("send", move || {
                    loop {
                        let out = sent.flow.next();
                        let last = matches!(out, Out::Exit(_));
                        sink(out);
                        if last {
                            break;
                        }
                    }
                    sent.flow.told();
                })
            })
            .and_then(|()| {
                thread("wait", move || {
                    wait(child, &waited);
                    // A slip in what follows must not leave the terminal on the list.
                    let _ = crate::crash::caught(|| {
                        on_end();
                        Ok(())
                    });
                    held(&all.by_id).remove(&name);
                    all.fewer.notify_all();
                })
            });
        if let Err(problem) = started {
            // Whichever threads did start come to their end with the program.
            running.flow.wind_up();
            end(&[Arc::clone(&running)]);
            running.flow.ended(None, Duration::ZERO);
            held(&running.master).take();
            held(&running.keys).take();
            held(&self.all.by_id).remove(&id);
            return Err(problem);
        }
        // The app went away while this one started.
        if self.all.shut.load(Ordering::SeqCst) {
            self.close(&id);
        }
        Ok(id)
    }

    fn add(&self, running: &Arc<Running>) -> String {
        let id = format!("t{}", self.all.count.fetch_add(1, Ordering::Relaxed) + 1);
        held(&self.all.by_id).insert(id.clone(), Arc::clone(running));
        id
    }

    fn get(&self, id: &str) -> Option<Arc<Running>> {
        held(&self.all.by_id).get(id).cloned()
    }

    /// Types `data` into the program.
    pub fn write(&self, id: &str, data: &[u8]) -> Result<(), String> {
        let over = || "This terminal has ended".to_owned();
        let running = self.get(id).ok_or_else(over)?;
        if running.ended.load(Ordering::SeqCst) {
            return Err(over());
        }
        let keys = held(&running.keys);
        let keys = keys.as_ref().ok_or_else(over)?;
        keys.send(data.to_vec()).map_err(|_| over())
    }

    /// Tells the program how many columns and rows it has. One that just ended needs no telling.
    pub fn resize(&self, id: &str, cols: u16, rows: u16) -> Result<(), String> {
        let Some(running) = self.get(id) else {
            return Ok(());
        };
        match held(&running.master).as_ref() {
            Some(master) => master
                .resize(size(cols, rows))
                .map_err(|e| format!("The terminal could not change its size: {e}")),
            None => Ok(()),
        }
    }

    /// The page has shown `bytes` more of the output.
    pub fn ack(&self, id: &str, bytes: usize) {
        if let Some(running) = self.get(id) {
            running.flow.ack(bytes);
        }
    }

    /// Whether closing it would stop something: an agent, or a program that
    /// runs in the shell.
    pub fn busy(&self, id: &str) -> bool {
        self.get(id).is_some_and(|running| running.busy())
    }

    /// Ends the terminal with everything that runs in it, and waits until its
    /// end has been dealt with. One that ended already stays as it is.
    pub fn close(&self, id: &str) {
        let Some(running) = self.get(id) else {
            return;
        };
        if !running.closing.swap(true, Ordering::SeqCst) {
            end(&[running]);
        }
        self.wait_fewer(SETTLE, |all| !all.contains_key(id));
    }

    /// Ends every terminal; none starts after this. For the app's exit.
    pub fn shut_down(&self) {
        self.all.shut.store(true, Ordering::SeqCst);
        self.close_all();
    }

    pub fn close_all(&self) {
        let here: Vec<Arc<Running>> = held(&self.all.by_id).values().cloned().collect();
        let open: Vec<Arc<Running>> = here
            .iter()
            .filter(|r| !r.closing.swap(true, Ordering::SeqCst))
            .cloned()
            .collect();
        end(&open);
        self.wait_fewer(SETTLE, |all| {
            !all.values().any(|r| here.iter().any(|h| Arc::ptr_eq(h, r)))
        });
    }

    fn wait_fewer(&self, most: Duration, done: impl Fn(&BTreeMap<String, Arc<Running>>) -> bool) {
        let _ = self
            .all
            .fewer
            .wait_timeout_while(held(&self.all.by_id), most, |all| !done(all));
    }
}

impl Running {
    #[cfg(unix)]
    fn front(&self) -> Option<u32> {
        let group = held(&self.master).as_ref()?.process_group_leader()?;
        u32::try_from(group).ok()
    }

    #[cfg(not(unix))]
    fn front(&self) -> Option<u32> {
        None
    }

    fn busy(&self) -> bool {
        if self.ended.load(Ordering::SeqCst) {
            return false;
        }
        // Windows does not say what runs in a shell, so there it may be something.
        !self.shell || cfg!(windows) || (self.front().is_some() && self.front() != self.pid)
    }

    #[cfg(unix)]
    fn tty(&self) -> Option<PathBuf> {
        held(&self.master).as_ref()?.tty_name()
    }

    #[cfg(not(unix))]
    fn tty(&self) -> Option<PathBuf> {
        None
    }
}

/// Ends the programs of `these`, with what they started.
fn end(these: &[Arc<Running>]) {
    let targets: Vec<tree::Target> = these
        .iter()
        .filter(|r| !r.ended.load(Ordering::SeqCst))
        .filter_map(|r| {
            // From here on nothing waits for the page, or the program could
            // hang on its own output and the terminal on the program.
            r.flow.wind_up();
            Some(tree::Target {
                pid: r.pid?,
                tty: r.tty(),
                front: r.front(),
            })
        })
        .collect();
    tree::end(&targets, |most| {
        let began = std::time::Instant::now();
        let gone = || these.iter().all(|r| r.ended.load(Ordering::SeqCst));
        while !gone() && began.elapsed() < most {
            std::thread::sleep(Duration::from_millis(10));
        }
        gone()
    });
}

/// Reads until the terminal is closed.
fn pump(mut reader: Box<dyn Read + Send>, flow: &Flow) {
    let mut chunk = vec![0u8; super::flow::PIECE];
    loop {
        match reader.read(&mut chunk) {
            Ok(0) => break,
            Ok(n) if flow.put(&chunk[..n]) => {}
            Ok(_) => break,
            Err(e) if e.kind() == std::io::ErrorKind::Interrupted => {}
            Err(_) => break,
        }
    }
    flow.drained();
}

/// Types what comes until the program has ended.
fn type_in(mut writer: Box<dyn Write + Send>, typed: &Receiver<Vec<u8>>) {
    while let Ok(data) = typed.recv() {
        if writer
            .write_all(&data)
            .and_then(|()| writer.flush())
            .is_err()
        {
            break;
        }
    }
}

/// Waits for the program to end, closes its terminal and sees the last of its
/// output and the end out to the page.
fn wait(mut child: Box<dyn Child + Send + Sync>, running: &Running) {
    let code = match child.wait() {
        Ok(status) if status.signal().is_none() => Some(status.exit_code() as i32),
        _ => None,
    };
    running.ended.store(true, Ordering::SeqCst);
    // Before the terminal is closed: closing it waits for its last output to be read.
    running.flow.wind_up();
    if cfg!(windows) {
        held(&running.keys).take();
    }
    let master = held(&running.master).take();
    drop(master);
    // An agent's helpers go with it. What a person put in the background of a
    // shell and left is theirs to keep, as in any terminal.
    if let Some(pid) = running.pid.filter(|_| !running.shell) {
        end_left_running(pid, LEFT);
    }
    running.flow.ended(code, DRAIN);
    // Not before its last output is read: letting go of it types a line end,
    // which the terminal would show as an empty line at the end.
    held(&running.keys).take();
    running.flow.wait_told(TELL);
}
