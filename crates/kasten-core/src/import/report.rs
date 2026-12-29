//! The end of planning: the project's page, and a page beside it that lists
//! in full what reads differently here and what did not come across, when
//! there is anything to list.

use std::collections::{HashMap, HashSet};

use super::ImportedBefore;
use super::again::{Again, FOLDER};
use super::files::project_page;
use super::front::{Keys, with_keys};
use super::markdown::{link_path, relative};
use super::plan::{Context, Head, Names, Plan, Written, clean_title, in_words, last_part};
use super::warnings::{Item, Warn, Warnings};
use crate::id::ulid_at;

pub(crate) fn finish(ctx: &Context, plan: &mut Plan) {
    let now = ctx.now.stamp();
    let day = ctx.now.day();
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
    tell_loose_files(plan);
    if plan.warnings.told().is_empty() || plan.nothing_new() {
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
    let path = names.free(ctx.vault, &dir, &title, ".md");
    let links = links(plan, &path);
    let body = body(ctx, &day, &plan.counts(), &plan.warnings, &links);
    let text = report_text(&title, &id, &now, &body);
    plan.report = Some(Written {
        path,
        text,
        id,
        title,
        ..Written::default()
    });
}

/// A report's page as Kasten keeps it: `body` under the keys every page has.
pub(crate) fn report_text(title: &str, id: &str, now: &str, body: &str) -> String {
    let keys = Keys {
        id,
        title,
        kind: "page",
        created: now,
        updated: now,
        tags: &[],
        parent: None,
        props: None,
    };
    with_keys("", body, &keys, "", &mut Warnings::default())
}

/// The report links the files no page does, so that they are found again and
/// go along when the project is exported.
fn tell_loose_files(plan: &mut Plan) {
    let mut linked: HashSet<&str> = HashSet::new();
    let written = plan.notes.iter().chain(&plan.boards).map(|w| &w.text);
    for text in written.chain(plan.days.iter().map(|d| &d.text)) {
        for folder in ["assets/", "sources/"] {
            linked.extend(text.match_indices(folder).map(|(at, _)| {
                let rest = &text[at..];
                let end = rest.find(|c: char| c.is_whitespace() || ")]\"<>|?#".contains(c));
                &rest[..end.unwrap_or(rest.len())]
            }));
        }
    }
    let loose: Vec<String> = files(plan)
        .filter(|(key, path)| {
            !linked.contains(link_path(path).as_str())
                && !linked.contains(path)
                && !plan.warnings.has(Warn::OtherFormats, key)
        })
        .map(|(key, _)| key.to_owned())
        .collect();
    for key in loose {
        plan.warnings.add(Warn::LooseFiles, key);
    }
}

/// The files that come in: what each is in the source, and its vault path.
fn files(plan: &Plan) -> impl Iterator<Item = (&str, &str)> {
    let copies = plan.copies.iter().map(|c| (&*c.key, &*c.path));
    copies.chain(plan.pdfs.iter().map(|p| (&*p.key, &*p.path)))
}

/// Links for the page at `at`, to the pages, days and files of the import by
/// what they are in the source.
fn links<'a>(plan: &'a Plan, at: &str) -> HashMap<&'a str, String> {
    let files = files(plan).map(|(key, path)| {
        let name = last_part(key).replace(['[', ']'], "");
        (key, format!("[{name}]({})", relative(at, path)))
    });
    let notes = plan.notes.iter();
    let notes = notes.map(|w| (w.key.as_str(), format!("[[{}]]", w.title)));
    let days = plan.days.iter().flat_map(|day| {
        let date = &day.date;
        let sources = day.sources.iter();
        sources.map(move |(key, _)| (key.as_str(), format!("[[{date}]]")))
    });
    files.chain(notes).chain(days).collect()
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
    warnings: &Warnings,
    links: &HashMap<&str, String>,
) -> String {
    let told = warnings.told();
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
            let linked = |item: &Item| links.contains_key(item.about.as_str());
            if t.items.len() <= 5 && !t.items.iter().any(linked) {
                continue;
            }
            out.push('\n');
            for item in &t.items {
                let words = format!("`{}`", warnings.shown(item).replace('`', "'"));
                out.push_str(&match (links.get(item.about.as_str()), &item.words) {
                    (Some(link), None) => format!("- {link}\n"),
                    (Some(link), Some(_)) => format!("- {link}: {words}\n"),
                    (None, _) => format!("- {words}\n"),
                });
            }
        }
    }
    out
}
