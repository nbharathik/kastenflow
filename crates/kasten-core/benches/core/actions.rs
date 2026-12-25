//! What one small action asks in a vault with a history, one call each: the
//! questions the window puts after a page was saved or opened. None of them
//! should grow with the notes (KASTEN_BENCH_NOTES) or the entries of history.

use criterion::Criterion;
use kasten_core::history::{Actor, History};
use kasten_core::{Instant, frontmatter};

use super::saves::{Typist, app_engine};

/// Entries history has at least, a save each.
const ENTRIES: usize = 2_000;

pub fn group(c: &mut Criterion) {
    let k = app_engine();
    let have = k.log(None, ENTRIES).unwrap().len();
    for n in have..ENTRIES {
        let path = format!("library/n{}.md", 1 + 10 * (40 + n % 50));
        let note = k.read(&path).unwrap();
        let body = format!("{}\nEntry {n}.\n", frontmatter::split(&note.text).body);
        k.save_body(&Actor::Human, &path, &body, &note.hash, Instant::now())
            .unwrap();
        k.commit_edits().unwrap();
    }
    let old = "library/n401.md".to_owned();
    let mut group = c.benchmark_group("action");
    group.sample_size(10);
    let mut typist = Typist::new(&k, 6);
    let own = [typist.path.clone()];
    group.bench_function("save and its echo", |b| {
        b.iter(|| {
            typist.save();
            k.outside_changes(&own, Instant::now().millis);
        })
    });
    group.bench_function("status bar after a save", |b| {
        b.iter_batched(
            || typist.save(),
            |()| k.activity(Instant::now().millis),
            criterion::BatchSize::PerIteration,
        )
    });
    group.bench_function("list", |b| b.iter(|| k.list().unwrap()));
    group.bench_function("tasks", |b| b.iter(|| k.tasks().unwrap()));
    group.bench_function("notes at", |b| b.iter(|| k.notes_at(&own).unwrap()));
    group.bench_function("backlinks", |b| b.iter(|| k.backlinks(&old).unwrap()));
    group.bench_function("history of a page", |b| {
        b.iter(|| k.log(Some(&old), 100).unwrap())
    });
    // What the first look costs: nothing is kept yet.
    group.bench_function("history of a page, first look", |b| {
        b.iter(|| {
            let fresh = History::open(k.root()).unwrap().unwrap();
            fresh.log(Some(&old), 100).unwrap()
        })
    });
    group.bench_function("history of a page after a commit", |b| {
        b.iter_batched(
            || {
                typist.save();
                k.commit_edits().unwrap()
            },
            |_| k.log(Some(&old), 100).unwrap(),
            criterion::BatchSize::PerIteration,
        )
    });
    group.bench_function("history of the vault", |b| {
        b.iter(|| k.log(None, 100).unwrap())
    });
    group.bench_function("who made a page", |b| {
        b.iter(|| k.first_commit(&old).unwrap())
    });
    group.bench_function("commit of a save", |b| {
        b.iter_batched(
            || typist.save(),
            |()| k.commit_edits().unwrap(),
            criterion::BatchSize::PerIteration,
        )
    });
    group.bench_function("note stats after a save", |b| {
        b.iter_batched(
            || typist.save(),
            |()| k.note_stats().unwrap(),
            criterion::BatchSize::PerIteration,
        )
    });
    group.bench_function("project summaries after a save", |b| {
        b.iter_batched(
            || typist.save(),
            |()| k.project_summaries("2026-10-06").unwrap(),
            criterion::BatchSize::PerIteration,
        )
    });
    group.bench_function("link graph after a save", |b| {
        b.iter_batched(
            || typist.save(),
            |()| k.graph(&kasten_core::graph::Scope::Vault).unwrap(),
            criterion::BatchSize::PerIteration,
        )
    });
    group.finish();
}
