//! What the search box asks with every key, on 20,000 notes: each under 50 ms,
//! most under 15. Common one- and two-letter beginnings, words inside words, a
//! misspelt word, two Chinese letters inside a sentence, and most of the words.

use std::path::PathBuf;
use std::sync::OnceLock;

use criterion::Criterion;
use kasten_core::{FindRequest, Kasten};

const NOTES: usize = 20_000;

/// The vault, with a sentence of Chinese in every tenth note.
fn vault() -> &'static PathBuf {
    static DIR: OnceLock<PathBuf> = OnceLock::new();
    DIR.get_or_init(|| {
        let dir = std::env::temp_dir().join(format!("kasten-bench-finding-{NOTES}"));
        if !dir.join(".kasten/cache/index.sqlite").exists() {
            let _ = std::fs::remove_dir_all(&dir);
            kasten_core::generate::generate_vault(&dir, NOTES, 0, 42).unwrap();
            for i in 0..NOTES / 10 {
                let file = dir.join(format!("library/n{}.md", i * 10 + 1));
                let text = std::fs::read_to_string(&file).unwrap();
                let more = [
                    "我们的项目计划已经完成",
                    "今天天气很好",
                    "使用KastenFlow管理笔记",
                ][i % 3];
                std::fs::write(file, format!("{text}{more}。\n")).unwrap();
            }
            Kasten::open(&dir).unwrap();
        }
        dir
    })
}

pub fn group(c: &mut Criterion) {
    let k = Kasten::open(vault()).unwrap();
    while k.fill_search().unwrap() {}
    let recent: Vec<String> = (0..12)
        .map(|i| format!("library/n{}.md", i * 10 + 1))
        .collect();
    for (name, query) in [
        ("one letter", "m"),
        ("two letters", "mo"),
        ("two words", "layout accuracy"),
        ("inside a word", "tenlo"),
        ("a misspelt word", "accuraxy layout"),
        ("Chinese inside a sentence", "项目"),
        ("most of the words", "layout accuracy katenlo mirsavu"),
        ("with filters", "tag:paper project:p2 model"),
    ] {
        c.bench_function(&format!("find, 20k notes, {name}"), |b| {
            b.iter(|| {
                k.find_notes(&FindRequest {
                    query: query.to_owned(),
                    limit: 20,
                    recent: recent.clone(),
                })
                .unwrap()
            })
        });
    }
    c.bench_function("find, 20k notes, the places in a note", |b| {
        b.iter(|| k.find_passages("library/n1.md", "layout", 20).unwrap())
    });
    c.bench_function("fill the search, nothing left", |b| {
        b.iter(|| k.fill_search().unwrap())
    });
}
