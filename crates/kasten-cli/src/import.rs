//! `kasten import` and `kasten undo`: notes from another app, a Markdown
//! folder or a KastenFlow project bundle moved in as one commit, and one
//! commit (such as an import) taken back.

use std::path::PathBuf;

use kasten_core::Instant;
use kasten_core::history::Actor;
use kasten_core::import::{ImportKind, ImportOptions, ImportSummary};

use crate::args::Args;
use crate::commands::{Outcome, json_text, open};
use crate::show::{say, say_err};

const KINDS: &str = "obsidian|markdown|notion|logseq|roam|evernote|heptabase|bundle";

fn kind(name: &str) -> Result<ImportKind, String> {
    match name.to_lowercase().as_str() {
        "obsidian" => Ok(ImportKind::Obsidian),
        "markdown" | "md" => Ok(ImportKind::Markdown),
        "notion" => Ok(ImportKind::Notion),
        "logseq" => Ok(ImportKind::Logseq),
        "roam" => Ok(ImportKind::Roam),
        "evernote" => Ok(ImportKind::Evernote),
        "heptabase" => Ok(ImportKind::Heptabase),
        "bundle" => Ok(ImportKind::Bundle),
        other => Err(format!(
            "Not a kind of import: {other} ({})",
            KINDS.replace('|', ", ")
        )),
    }
}

/// "8 notes, 2 journal days, 1 board, 3 files"
fn counts(s: &ImportSummary) -> String {
    let parts: Vec<String> = [
        (s.notes, "note", "notes"),
        (s.days + s.days_appended, "journal day", "journal days"),
        (s.boards, "board", "boards"),
        (s.files, "file", "files"),
        (s.tags, "tag", "tags"),
    ]
    .into_iter()
    .filter(|(n, _, _)| *n > 0)
    .map(|(n, one, many)| format!("{n} {}", if n == 1 { one } else { many }))
    .collect();
    if parts.is_empty() {
        "nothing new".to_owned()
    } else {
        parts.join(", ")
    }
}

/// What changes on the way, what cannot come over, and what a bundle's
/// import settles because this vault has the same thing already.
fn details(s: &ImportSummary) {
    if let Some(before) = &s.before {
        say!(
            "  It came in before, on {}: {} already here, {} written anew.",
            before.day,
            before.same,
            before.updated
        );
    }
    for line in s.changes.iter().chain(&s.warnings) {
        say!("  {line}");
    }
    for conflict in &s.conflicts {
        say!("  {}: {}", conflict.what, conflict.resolution);
    }
}

/// `kasten import FOLDER [--kind K] [--project TITLE] [--dry-run]`
pub fn import(args: &Args) -> Outcome {
    let source = args.positional.get(1).map(PathBuf::from).ok_or_else(|| {
        format!(
            "Which folder? {} import FOLDER [--kind {KINDS}] [--project TITLE] [--dry-run]",
            crate::program()
        )
    })?;
    let options = ImportOptions {
        kind: args.value("--kind").map(kind).transpose()?,
        project: args.value("--project").map(str::to_owned),
        ..ImportOptions::default()
    };
    let kasten = open(args)?;
    // Such as an import that was cut short and taken back.
    for notice in kasten.notices() {
        say_err!("{notice}");
    }
    let now = Instant::now();
    if args.has("--dry-run") {
        let plan = kasten
            .plan_import(&source, &options, now)
            .map_err(|e| e.to_string())?;
        if args.has("--json") {
            say!("{}", json_text(serde_json::json!(plan)));
            return Ok(0);
        }
        say!(
            "Would import {} into “{}”: {}.",
            plan.kind.with_article(),
            plan.project,
            counts(&plan)
        );
        details(&plan);
        return Ok(0);
    }
    let done = kasten
        .import(&Actor::Human, &source, &options, now)
        .map_err(|e| e.to_string())?;
    if args.has("--json") {
        say!("{}", json_text(serde_json::json!(done)));
        return Ok(0);
    }
    let s = &done.summary;
    say!(
        "Imported {} into “{}” ({}): {}.",
        s.kind.with_article(),
        s.project,
        s.project_path,
        counts(s)
    );
    details(s);
    if let Some(report) = &s.report_path {
        say!("The full list is in {report}");
    }
    if let Some(commit) = &done.commit {
        say!("Undo it with: {} undo {commit}", crate::program());
    }
    Ok(0)
}

/// `kasten undo COMMIT`
pub fn undo(args: &Args) -> Outcome {
    let rev = args
        .positional
        .get(1)
        .ok_or_else(|| format!("Which commit? {} undo COMMIT", crate::program()))?;
    let kasten = open(args)?;
    let undone = kasten
        .undo_commit(rev, Instant::now())
        .map_err(|e| e.to_string())?;
    if args.has("--json") {
        say!("{}", json_text(serde_json::json!(undone)));
    } else if let Some(conflict) = &undone.conflict {
        say!(
            "Nothing undone: {} ({}) changed after “{}”.",
            conflict.path,
            conflict.detail,
            conflict.summary
        );
    } else {
        let log = kasten.log(None, 1).map_err(|e| e.to_string())?;
        let summary = log.first().map_or("", |c| c.summary.as_str());
        say!(
            "Undid “{}”.",
            summary.strip_prefix("undo: ").unwrap_or(summary)
        );
    }
    Ok(if undone.conflict.is_some() { 1 } else { 0 })
}
