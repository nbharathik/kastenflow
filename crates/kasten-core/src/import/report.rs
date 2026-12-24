//! The end of planning: the project's page, and a page beside it that lists
//! in full what reads differently here and what did not come across, when
//! there is anything to list.

use std::collections::HashMap;

use super::ImportedBefore;
use super::again::{Again, FOLDER};
use super::files::project_page;
use super::front::{Keys, with_keys};
use super::plan::{Context, Head, Names, Plan, Written, clean_title, in_words, last_part};
use super::warnings::{Told, Warnings};
use crate::id::ulid_at;

pub(crate) fn finish(ctx: &Context, plan: &mut Plan) {
    let now = ctx.now.rfc3339();
    let day = now[..10].to_owned();
    let slug = last_part(&ctx.folder);
    if ctx.before.is_none() {
        plan.project_page = Some(project_page(ctx, &plan.counts()));
    }
    let ledger = ctx
        .before
        .as_ref()
        .map_or(format!("{FOLDER}/{slug}.json"), |b| b.file.clone());
    plan.head = Some(Head {
        kind: ctx.kind,
        name: ctx.name.clone(),
        project: ctx.project.clone(),
        folder: ctx.folder.clone(),
        project_id: match (&ctx.before, &plan.project_page) {
            (Some(before), _) => before.project_id.clone(),
            (None, Some(page)) => page.id.clone(),
            (None, None) => String::new(),
        },
        ledger_there: ctx.vault.root().join(&ledger).exists(),
        ledger,
        before: ctx.before.as_ref().map(|before| since(before, plan)),
        day: day.clone(),
    });
    if let Some(before) = &ctx.before {
        plan.known = before.entries().clone();
    }
    let told = plan.warnings.told();
    if told.is_empty() || plan.nothing_new() {
        return;
    }
    let title = clean_title(&match &ctx.before {
        None => format!("Import report: {}", ctx.project),
        Some(_) => format!("Import report: {}, {day}", ctx.project),
    });
    // The names the plan's own pages took are not on disk yet.
    let mut names = Names::default();
    for w in &plan.notes {
        names.claim(&w.path);
    }
    let dir = format!("{}/pages", ctx.folder);
    let id = ulid_at(ctx.now.millis);
    let titles: HashMap<&str, &str> = plan
        .notes
        .iter()
        .map(|w| (w.key.as_str(), w.title.as_str()))
        .collect();
    let body = body(ctx, &day, &plan.counts(), &told, &titles);
    let keys = Keys {
        id: &id,
        title: &title,
        kind: "page",
        created: &now,
        updated: &now,
        tags: &[],
        parent: None,
        props: None,
    };
    let text = with_keys("", &body, &keys, "", &mut Warnings::default());
    plan.report = Some(Written {
        path: names.free(ctx.vault, &dir, &title, ".md"),
        text,
        id,
        title,
        ..Written::default()
    });
}

/// What an import after the first one finds here.
fn since(before: &Again, plan: &Plan) -> ImportedBefore {
    let updated = plan.notes.iter().filter(|w| w.over.is_some()).count()
        + plan.boards.iter().filter(|w| w.over.is_some()).count()
        + plan.days.iter().filter(|d| d.over.is_some()).count();
    ImportedBefore {
        day: before.day.clone(),
        same: before.same(),
        updated,
    }
}

fn body(
    ctx: &Context,
    day: &str,
    counts: &[String],
    told: &[Told],
    titles: &HashMap<&str, &str>,
) -> String {
    let mut out = format!(
        "What came from {} “{}” on {day}: {}. The folder itself was not changed.\n",
        ctx.kind.with_article(),
        ctx.name.replace(['[', ']'], ""),
        in_words(counts),
    );
    for (change, heading) in [
        (false, "What did not come across as it was"),
        (true, "What reads differently here"),
    ] {
        let mut some = told.iter().filter(|t| t.change == change).peekable();
        if some.peek().is_none() {
            continue;
        }
        out.push_str(&format!("\n## {heading}\n"));
        for t in some {
            out.push_str(&format!("\n{}\n", t.sentence));
            // What the sentence names already is not listed again.
            if t.items.len() <= 5 && t.items.iter().all(|i| !titles.contains_key(i.as_str())) {
                continue;
            }
            out.push('\n');
            for item in &t.items {
                match titles.get(item.as_str()) {
                    Some(title) => out.push_str(&format!("- [[{title}]]\n")),
                    None => out.push_str(&format!("- `{}`\n", item.replace('`', "'"))),
                }
            }
        }
    }
    out
}
