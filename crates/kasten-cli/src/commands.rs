//! The commands, each a thin call into kasten-core (the CLI
//! never writes vault files itself).

use std::path::{Path, PathBuf};

use kasten_core::dates::due_at;
use kasten_core::history::Actor;
use kasten_core::thought::{Meaning, Thought};
use kasten_core::{Instant, Kasten, home_folder};

use crate::args::Args;
use crate::show::{say, say_err};

pub type Outcome = Result<i32, String>;

/// Opens the vault, and says beside the answer what is wrong with it: its
/// settings, its history, or an import that was cut short and taken back.
pub fn open(args: &Args) -> Result<Kasten, String> {
    let kasten = Kasten::open(args.vault()?).map_err(|e| e.to_string())?;
    for notice in kasten.notices() {
        say_err!("{notice}.");
    }
    Ok(kasten)
}

pub fn json_text(value: serde_json::Value) -> String {
    serde_json::to_string_pretty(&value).unwrap_or_default()
}

pub fn when(millis: u64) -> String {
    let at = Instant { millis };
    let clock = at
        .clock()
        .unwrap_or_else(|| at.rfc3339()[11..16].to_owned());
    format!("{} {clock}", at.day())
}

/// Whether `dir` is the person's home folder, however it is written.
fn is_home(dir: &Path) -> bool {
    let whole = |path: &Path| std::fs::canonicalize(path).ok();
    home_folder().is_some_and(|home| whole(&home).is_some() && whole(&home) == whole(dir))
}

/// `kasten init [DIR] [--name NAME]`
pub fn init(args: &Args) -> Outcome {
    let dir = match args.positional.get(1) {
        Some(dir) => PathBuf::from(dir),
        None => args
            .vault()
            .or_else(|_| std::env::current_dir().map_err(|e| e.to_string()))?,
    };
    if is_home(&dir) && !dir.join(".kasten").is_dir() {
        return Err(format!(
            "{} is your home folder, and a vault's history keeps every file in it. Give the vault a folder of its own: {} init DIR",
            dir.display(),
            crate::program()
        ));
    }
    let name = args.value("--name").map(str::to_owned).unwrap_or_else(|| {
        dir.file_name()
            .map_or_else(|| "Kasten".to_owned(), |n| n.to_string_lossy().into_owned())
    });
    let kasten = Kasten::init(&dir, &name).map_err(|e| e.to_string())?;
    // A new vault has templates and no note yet.
    let notes = kasten.list().map_or(0, |all| {
        all.iter().filter(|note| note.kind != "template").count()
    });
    if args.has("--json") {
        say!(
            "{}",
            json_text(
                serde_json::json!({ "vault": dir, "notes": notes, "history": kasten.has_history() })
            )
        );
        return Ok(0);
    }
    say!(
        "Vault ready at {} ({}, history on).",
        dir.display(),
        match notes {
            1 => "1 note".to_owned(),
            n => format!("{n} notes"),
        }
    );
    Ok(0)
}

/// What `capture` was given: the text, from the words or the input, and the tags.
pub fn captured(args: &Args) -> Result<(String, Vec<String>), String> {
    let text = args.positional[1..].join(" ");
    let text = if text.trim().is_empty() || text.trim() == "-" {
        std::io::read_to_string(std::io::stdin()).map_err(|e| e.to_string())?
    } else {
        text
    };
    if text.trim().is_empty() {
        return Err("Nothing to capture: pass the text or pipe it in".into());
    }
    let tags: Vec<String> = args
        .value("--tags")
        .map(|t| {
            t.split(',')
                .map(|s| s.trim().to_owned())
                .filter(|s| !s.is_empty())
                .collect()
        })
        .unwrap_or_default();
    Ok((text, tags))
}

/// `kasten capture TEXT... [--tags a,b] [--plain]`
pub fn capture(args: &Args) -> Outcome {
    let (text, tags) = captured(args)?;
    let kasten = open(args)?;
    let now = Instant::now();
    let (note, thought) = if args.has("--plain") {
        let note = kasten.capture(&Actor::Human, &text, &tags, now);
        (note.map_err(|e| e.to_string())?, None)
    } else {
        let kept = kasten
            .keep_thought(&Actor::Human, &text, &tags, None, now)
            .map_err(|e| e.to_string())?;
        (kept.note, Some(kept.thought))
    };
    if args.has("--json") {
        say!("{}", json_text(serde_json::json!(note.meta)));
        return Ok(0);
    }
    if note.meta.kind == "project" {
        say!(
            "Added to the to-dos of “{}” in {}",
            note.meta.title,
            note.meta.path
        );
    } else {
        say!("Captured “{}” in {}", note.meta.title, note.meta.path);
    }
    if let Some(said) = thought.as_ref().and_then(understood) {
        say!("{said}");
    }
    Ok(0)
}

/// What was understood, in one line: `To-do for 2026-12-25 14:00, #work`.
/// None when the words are only words.
fn understood(thought: &Thought) -> Option<String> {
    let mut said = if thought.todo { "To-do" } else { "Note" }.to_owned();
    if thought.todo
        && let Some((day, time)) = due_at(&thought.line)
    {
        said.push_str(&format!(" for {day}"));
        if let Some(time) = time {
            said.push_str(&format!(" {time}"));
        }
    }
    for part in &thought.parts {
        match &part.meaning {
            Meaning::Repeat { rule } => said.push_str(&format!(", {rule}")),
            Meaning::Project { title, .. } => said.push_str(&format!(", in {title}")),
            Meaning::Tag { tag } => said.push_str(&format!(", #{tag}")),
            Meaning::Todo | Meaning::When { .. } | Meaning::Link => {}
        }
    }
    (said != "Note").then_some(said)
}

/// `kasten verify` exits 1 when it finds problems. The backup remote is
/// reached only with `--remote`: the vault's config names it, so reaching
/// it is the person's choice.
pub fn verify(args: &Args) -> Outcome {
    let kasten = open(args)?;
    let remote = kasten.config().git.remote;
    if args.has("--remote") {
        kasten.confirm_remote(remote.as_deref());
    }
    let report = kasten.verify().map_err(|e| e.to_string())?;
    // With --remote, the backup is also read back: it holds what this
    // computer last sent it, and what is fetched from it is whole.
    let check = (args.has("--remote") && remote.is_some() && kasten.has_history())
        .then(|| kasten.verify_remote(Instant::now().millis));
    let check_ok = check
        .as_ref()
        .is_none_or(|c| c.as_ref().is_ok_and(|c| c.ok));
    if args.has("--json") {
        let mut value = serde_json::json!(report);
        if let Some(check) = &check {
            value["remoteCheck"] = match check {
                Ok(check) => serde_json::json!(check),
                Err(err) => serde_json::json!({ "ok": false, "error": err.to_string() }),
            };
        }
        say!("{}", json_text(value));
    } else {
        // Slide decks are mentioned only when the vault has some.
        let decks = match report.decks {
            0 => String::new(),
            1 => ", 1 deck".to_owned(),
            n => format!(", {n} decks"),
        };
        say!(
            "Checked {}, {}{decks} and {} git objects.",
            counted(report.notes, "note"),
            counted(report.boards, "board"),
            report.git_objects
        );
        for p in &report.problems {
            say!(
                "  {:<16} {}  {}",
                p.kind,
                p.path.as_deref().unwrap_or("-"),
                p.detail
            );
        }
        if report.problems.is_empty() {
            say!("No problems found.");
        }
        match &check {
            Some(Ok(check)) if check.ok => say!(
                "The backup holds what this computer sent it, and {} fetched objects read back whole.",
                check.objects
            ),
            Some(Ok(check)) => {
                for problem in &check.problems {
                    say!("  backup           -  {problem}");
                }
            }
            // The unreachable backup is already a problem above.
            Some(Err(err)) if report.problems.iter().all(|p| p.kind != "remote") => {
                say!("  backup           -  {err}");
            }
            _ => {}
        }
        if remote.is_some() && !args.has("--remote") {
            say!("The backup remote was not reached; add --remote to check it.");
        }
    }
    Ok(if report.problems.is_empty() && check_ok {
        0
    } else {
        1
    })
}

/// A note named by path or by title.
fn note_path(kasten: &Kasten, name: &str) -> Result<String, String> {
    if kasten_core::note_name::is_note(name) && kasten.vault().exists(name) {
        return Ok(name.to_owned());
    }
    kasten
        .path_of_title(name)
        .map_err(|e| e.to_string())?
        .ok_or_else(|| format!("No note called {name}"))
}

/// `kasten history [NOTE] [--limit N]`
pub fn history(args: &Args) -> Outcome {
    let kasten = open(args)?;
    if !kasten.has_history() {
        // One that is damaged was just said to be, and is not to be started over.
        return Err(match kasten.history_trouble() {
            Some(_) => "There is no history to show".to_owned(),
            None => format!(
                "This vault has no history yet (run {} start-history in it)",
                crate::program()
            ),
        });
    }
    let path = match args.positional.get(1) {
        Some(name) => Some(
            note_path(&kasten, &args.positional[1..].join(" "))
                .or_else(|_| note_path(&kasten, name))?,
        ),
        None => None,
    };
    let log = kasten
        .log(path.as_deref(), args.number("--limit", 20)?)
        .map_err(|e| e.to_string())?;
    if args.has("--json") {
        say!("{}", json_text(serde_json::json!(log)));
    } else {
        for c in &log {
            say!(
                "{}  {}  {:<20} {}",
                &c.id[..10],
                when(c.time),
                c.author,
                c.summary
            );
        }
    }
    Ok(0)
}

/// `kasten restore NOTE COMMIT`, or `kasten restore --vault-wide COMMIT`
pub fn restore(args: &Args) -> Outcome {
    let kasten = open(args)?;
    let now = Instant::now();
    if args.has("--vault-wide") {
        let rev = args.positional.get(1).ok_or_else(|| {
            format!(
                "Which commit? {} restore --vault-wide COMMIT",
                crate::program()
            )
        })?;
        let report = kasten
            .restore_vault(&Actor::Human, rev, now)
            .map_err(|e| e.to_string())?;
        if args.has("--json") {
            say!("{}", json_text(serde_json::json!(report)));
            return Ok(0);
        }
        say!(
            "Restored {} files; {} made since went to the trash.",
            report.written.len() - report.trashed.len(),
            report.trashed.len()
        );
        return Ok(0);
    }
    let usage = || format!("Usage: {} restore NOTE COMMIT", crate::program());
    let [_, name @ .., rev] = args.positional.as_slice() else {
        return Err(usage());
    };
    if name.is_empty() {
        return Err(usage());
    }
    let path = note_path(&kasten, &name.join(" "))?;
    let note = kasten
        .restore_version(&Actor::Human, &path, rev, now)
        .map_err(|e| e.to_string())?;
    if args.has("--json") {
        say!("{}", json_text(serde_json::json!(note.meta)));
        return Ok(0);
    }
    say!("Restored “{}” as its newest version.", note.meta.title);
    Ok(0)
}

/// `kasten reindex`
pub fn reindex(args: &Args) -> Outcome {
    let kasten = open(args)?;
    let started = std::time::Instant::now();
    let count = kasten.reindex().map_err(|e| e.to_string())?;
    let ms = started.elapsed().as_millis() as u64;
    if args.has("--json") {
        say!(
            "{}",
            json_text(serde_json::json!({ "notes": count, "ms": ms }))
        );
    } else {
        say!("Indexed {count} notes in {ms} ms.");
    }
    Ok(0)
}

fn counted(n: usize, what: &str) -> String {
    format!("{n} {what}{}", if n == 1 { "" } else { "s" })
}

/// `kasten dev-generate DIR [--notes N] [--boards N] [--tagged N] [--pictures N]`:
/// the big vault for performance checks; `--tagged` of its notes are one
/// database (`#work`), `--pictures` of those with a cover. Never a real vault.
pub fn generate(args: &Args) -> Outcome {
    let dir = args.positional.get(1).ok_or_else(|| {
        format!(
            "Usage: {} dev-generate DIR [--notes N] [--boards N] [--tagged N] [--pictures N]",
            crate::program()
        )
    })?;
    let dir = PathBuf::from(dir);
    if dir.exists()
        && std::fs::read_dir(&dir)
            .map_err(|e| e.to_string())?
            .next()
            .is_some()
    {
        return Err(format!("{} is not empty", dir.display()));
    }
    let notes = args.number("--notes", 10_000)?;
    let boards = args.number("--boards", 50)?;
    let tagged = args.number("--tagged", 0)?;
    let pictures = args.number("--pictures", tagged * 2 / 15)?;
    kasten_core::generate::generate_vault(&dir, notes, boards, 42).map_err(|e| e.to_string())?;
    if tagged > 0 {
        kasten_core::generate::generate_database(&dir, notes, tagged, pictures, 42)
            .map_err(|e| e.to_string())?;
    }
    let started = std::time::Instant::now();
    let kasten = Kasten::open(&dir).map_err(|e| e.to_string())?;
    let ms = started.elapsed().as_millis() as u64;
    let notes = kasten.list().map(|l| l.len()).unwrap_or(0);
    if args.has("--json") {
        say!(
            "{}",
            json_text(
                serde_json::json!({ "vault": dir, "notes": notes, "boards": boards, "ms": ms })
            )
        );
    } else {
        say!(
            "Generated {notes} notes and {boards} boards in {}; indexed in {ms} ms.",
            dir.display()
        );
    }
    Ok(0)
}
