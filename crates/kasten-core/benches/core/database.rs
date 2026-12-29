//! A tag database of 3,000 rows in a vault of 10,000 notes: what its views and
//! its calculated properties ask of the core.

use std::path::PathBuf;
use std::sync::OnceLock;

use criterion::{BatchSize, Criterion};
use kasten_core::Kasten;
use kasten_core::tag_query::apply_view;
use kasten_core::tags::formula::Day;
use serde_json::json;

use super::notes;

fn vault() -> &'static PathBuf {
    static DIR: OnceLock<PathBuf> = OnceLock::new();
    DIR.get_or_init(|| {
        let dir = std::env::temp_dir().join(format!("kasten-bench-database-{}", notes()));
        if !dir.join(".kasten/cache/index.sqlite").exists() {
            let _ = std::fs::remove_dir_all(&dir);
            kasten_core::generate::generate_vault(&dir, notes(), 50, 42).unwrap();
            kasten_core::generate::generate_database(&dir, notes(), notes() * 3 / 10, 40, 42)
                .unwrap();
            Kasten::open(&dir).unwrap();
        }
        dir
    })
}

pub fn group(c: &mut Criterion) {
    let k = Kasten::open(vault()).unwrap();
    let everything = k.list().unwrap();
    let schema = k
        .tag_schemas()
        .unwrap()
        .into_iter()
        .find(|s| s.name == "work")
        .unwrap();
    let mut counting = schema.clone();
    for def in &mut counting.properties {
        if def.kind == "formula" {
            def.formula = Some("count_backlinks()".into());
        }
    }
    let rows: Vec<_> = everything
        .iter()
        .filter(|n| n.tags.iter().any(|t| t == "work"))
        .cloned()
        .collect();
    let today = Day::parse("2026-10-01").unwrap();
    let mut group = c.benchmark_group("tag database");
    group.sample_size(20);
    group.bench_function("filter and sort 3k rows", |b| {
        let view = json!({"filter": [{"key": "points", "op": "lt", "value": 80}], "sort": [{"key": "due", "dir": "desc"}, {"key": "owner", "dir": "asc"}]});
        b.iter_batched(
            || rows.clone(),
            |rows| apply_view(rows, &view, Some(&schema)).len(),
            BatchSize::LargeInput,
        )
    });
    for (name, schema) in [
        ("calculate a formula for 3k rows", &schema),
        ("count the links to 3k rows", &counting),
    ] {
        group.bench_function(name, |b| {
            b.iter_batched(
                || rows.clone(),
                |mut rows| {
                    k.fill_formulas(schema, &mut rows, &everything, today)
                        .unwrap()
                },
                BatchSize::LargeInput,
            )
        });
    }
    group.bench_function("count the links to 3k rows, one by one", |b| {
        b.iter(|| {
            rows.iter()
                .map(|n| k.backlinks(&n.path).unwrap().len())
                .sum::<usize>()
        })
    });
    group.finish();
}
