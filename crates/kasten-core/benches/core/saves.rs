//! What follows a save in the app: the echo of the engine's own write coming
//! back from the file watcher, history's check for changed files, the
//! watcher's batching, and what search, health and the edit commit cost right
//! after a save. They run on a copy of the 10,000-note vault with history
//! started and the walk memo on, as the app has it, and apart from the vault
//! the other benchmarks use so that their numbers stay comparable run to run.

use std::path::{Path, PathBuf};
use std::sync::OnceLock;

use criterion::{BatchSize, Criterion};
use kasten_core::history::Actor;
use kasten_core::watch::Pending;
use kasten_core::{Instant, Kasten, frontmatter};

use super::{big_vault, notes};

/// Copies a folder without Git's, the cache and the lock: the copy builds its
/// own index and starts its own history.
fn copy_tree(from: &Path, to: &Path, rel: &str) {
    std::fs::create_dir_all(to).unwrap();
    for entry in std::fs::read_dir(from).unwrap() {
        let entry = entry.unwrap();
        let name = entry.file_name().to_string_lossy().into_owned();
        let here = if rel.is_empty() {
            name.clone()
        } else {
            format!("{rel}/{name}")
        };
        if matches!(
            here.as_str(),
            ".git" | ".kasten/cache" | ".kasten/write.lock"
        ) {
            continue;
        }
        if entry.file_type().unwrap().is_dir() {
            copy_tree(&entry.path(), &to.join(&name), &here);
        } else {
            std::fs::copy(entry.path(), to.join(&name)).unwrap();
        }
    }
}

/// The history-enabled copy, made once per run (an old one is removed first,
/// as `marks_vault` does).
fn history_vault() -> &'static PathBuf {
    static DIR: OnceLock<PathBuf> = OnceLock::new();
    DIR.get_or_init(|| {
        let dir = std::env::temp_dir().join(format!("kasten-bench-history-{}", notes()));
        let _ = std::fs::remove_dir_all(&dir);
        copy_tree(big_vault(), &dir, "");
        let k = Kasten::open(&dir).unwrap();
        k.start_history().unwrap();
        dir
    })
}

/// An engine as the app runs it.
pub fn app_engine() -> Kasten {
    let k = Kasten::open(history_vault()).unwrap();
    k.memo_walks();
    k.start_history().unwrap();
    k
}

/// One note, saved again and again with its last line changed, so it stays
/// the size of a real one (as the "save a body" benchmark does).
pub struct Typist<'a> {
    k: &'a Kasten,
    pub path: String,
    base: String,
    n: u64,
}

impl<'a> Typist<'a> {
    /// The `j`th library page of the generated vault.
    pub fn new(k: &'a Kasten, j: usize) -> Self {
        let path = format!("library/n{}.md", 1 + 10 * j);
        let first = k.read(&path).unwrap();
        let base = frontmatter::split(&first.text)
            .body
            .lines()
            .filter(|line| !line.starts_with("Typed "))
            .map(|line| format!("{line}\n"))
            .collect();
        Typist {
            k,
            path,
            base,
            n: 0,
        }
    }

    pub fn save(&mut self) {
        self.n += 1;
        let note = self.k.read(&self.path).unwrap();
        let body = format!("{}Typed {}.\n", self.base, self.n);
        self.k
            .save_body(&Actor::Human, &self.path, &body, &note.hash, Instant::now())
            .unwrap();
    }
}

pub fn group(c: &mut Criterion) {
    let k = app_engine();
    // Each benchmark types into notes of its own, so one's saves are not
    // another's starting point.
    let mut plain = Typist::new(&k, 0);
    c.bench_function("save a body, history and memo on", |b| {
        b.iter(|| plain.save())
    });
    // The engine's own write comes back from the watcher, which reports it as
    // a change made outside.
    let mut echoed = Typist::new(&k, 1);
    let echo = [echoed.path.clone()];
    c.bench_function("save then echo", |b| {
        b.iter(|| {
            echoed.save();
            k.outside_changes(&echo, Instant::now().millis);
        })
    });
    let mut searched = Typist::new(&k, 3);
    c.bench_function("search after a save", |b| {
        b.iter(|| {
            searched.save();
            k.search("layout accuracy", 20).unwrap()
        })
    });
    let mut checked = Typist::new(&k, 4);
    c.bench_function("health after a save", |b| {
        b.iter(|| {
            checked.save();
            k.health(Instant::now().millis)
        })
    });
    let mut one = Typist::new(&k, 5);
    c.bench_function("commit edits, 1 note", |b| {
        b.iter(|| {
            one.save();
            k.commit_edits().unwrap()
        })
    });
    // The watcher's batch for a folder of that many files, as the watcher
    // gathers it: the paths are made before the timing starts.
    let root = k.root().canonicalize().unwrap();
    let files: Vec<PathBuf> = k
        .vault()
        .files_among(&[".md"])
        .unwrap()
        .into_iter()
        .take(10_000)
        .map(|f| root.join(f.path))
        .collect();
    assert!(files.len() >= 10_000, "the vault has {} notes", files.len());
    let batch = |b: &mut criterion::Bencher, count: usize| {
        b.iter_batched(
            || files[..count].to_vec(),
            |paths| {
                let mut pending = Pending::default();
                pending.add(&root, paths, false);
                pending.take()
            },
            BatchSize::LargeInput,
        )
    };
    c.bench_function("watch batch, 1,000", |b| batch(b, 1_000));

    // Over about 100 ms each.
    let mut group = c.benchmark_group("slow");
    group.sample_size(10);
    group.bench_function("watch batch, 10,000", |b| batch(b, 10_000));
    // What History has to look at, after one save with nothing committed
    // since the last look.
    let mut dirtied = Typist::new(&k, 2);
    k.commit_external().unwrap();
    k.commit_edits().unwrap();
    group.bench_function("history dirty, 10k", |b| {
        b.iter_batched(
            || dirtied.save(),
            |()| k.dirty().unwrap(),
            BatchSize::PerIteration,
        )
    });
    let mut twenty: Vec<Typist> = (10..30).map(|j| Typist::new(&k, j)).collect();
    group.bench_function("commit edits, 20 notes", |b| {
        b.iter(|| {
            for typist in &mut twenty {
                typist.save();
            }
            k.commit_edits().unwrap()
        })
    });
    group.finish();
}
