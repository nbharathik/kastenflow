//! The engines of an automation, tried against what could do harm: programs
//! that run on, report a command or start with tools of their own, a chat model
//! that asks for what it was not given, and vaults that hold files meant to
//! steer an agent. No test starts Claude Code or Codex or asks a provider: a
//! script of lines or a small shell program stands in.

mod arguments;
mod chat;
mod estimates;
#[cfg(unix)]
mod programs;
mod watched;

use std::collections::BTreeMap;
use std::fs;
use std::path::Path;
use std::sync::atomic::AtomicBool;
use std::time::Duration;

use kasten_core::agent::{ChangeSet, Session};
use kasten_core::automation::{Engine, Job, Limits};
use kasten_core::{Instant, Kasten};

use super::watch::Bounds;

pub(super) fn bounds() -> Bounds {
    Bounds {
        time: Duration::from_secs(20),
        grace: Duration::from_millis(300),
        ..Bounds::of(&Limits::default())
    }
}

/// What a job needs to live as long as it does.
pub(super) struct Run {
    pub session: Session,
    pub set: ChangeSet,
    pub cancel: AtomicBool,
}

impl Run {
    pub fn new(kasten: &Kasten) -> Run {
        let session = Session::named("automation: Weekly review", Instant::now());
        Run {
            set: kasten.begin_changes(&session, Instant::now()),
            session,
            cancel: AtomicBool::new(false),
        }
    }

    pub fn job<'a>(&'a self, kasten: &'a Kasten, engine: Engine, limits: Limits) -> Job<'a> {
        Job {
            kasten,
            session: &self.session,
            changes: &self.set.id,
            engine,
            provider: None,
            model: None,
            prompt: "Tidy the inbox",
            limits,
            cancel: &self.cancel,
        }
    }
}

/// Every file of a vault but its cache, git's index of files looked at and the
/// proposals in Review.
pub(super) fn everything(root: &Path) -> BTreeMap<String, Vec<u8>> {
    let mut all = BTreeMap::new();
    let mut folders = vec![root.to_path_buf()];
    while let Some(dir) = folders.pop() {
        for entry in fs::read_dir(&dir).unwrap() {
            let path = entry.unwrap().path();
            let name = path.strip_prefix(root).unwrap().display().to_string();
            let name = name.replace('\\', "/");
            if [".kasten/cache", ".kasten/proposals", ".git/index"].contains(&name.as_str()) {
                continue;
            }
            if path.is_dir() {
                folders.push(path);
            } else {
                all.insert(name, fs::read(&path).unwrap());
            }
        }
    }
    all
}
