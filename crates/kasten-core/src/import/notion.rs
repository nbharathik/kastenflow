//! A Notion export (Markdown & CSV, unzipped) as a KastenFlow project:
//!
//! - pages keep their nesting as sub-pages (`parent`), titled by their
//!   first heading, without the ids;
//! - a database (`Title <id>.csv`, or `_all.csv`) becomes a tag with a
//!   schema of its columns, a page listing its rows, and a page per row
//!   tagged with it and holding the row's values as `props`; pictures and
//!   files in a column are shown on the row's page;
//! - links, by relative path or `notion.so` address, become `[[links]]`;
//!   callouts (`<aside>`) become callouts, `@September 20, 2026` a day.

use std::collections::{HashMap, HashSet};

use super::again::{Standing, standing};
use super::files::place_files;
use super::front::{Keys, with_keys};
use super::notion_body::{file_values, page_body, shown_files, without_values};
use super::notion_db;
use super::notion_read::{Export, Page, Role};
use super::plan::{
    Context, Names, Plan, Written, loses_marks, parent_folder, stamp, unique_titles,
};
use super::resolve::{Resolver, rewrite_body};
use super::warnings::{Warn, Warnings};
use super::watch::ImportStage;
use crate::error::Result;
use crate::id::ulid_at;
use crate::tags::schema_yaml;

/// Where a page goes.
#[derive(Debug, Clone)]
struct Place {
    parent: Option<usize>,
    title: String,
    path: String,
    id: String,
    standing: Standing,
}

pub(crate) fn plan(ctx: &Context, export: &Export, warnings: Warnings) -> Result<Plan> {
    let mut plan = Plan {
        warnings,
        ..Plan::default()
    };
    let mut names = Names::default();
    let mut resolver = Resolver::default();
    place_files(ctx, &mut names, &export.files, &mut resolver, &mut plan)?;
    let pages = &export.pages;
    let places = places(ctx, &mut names, pages);

    let mut kasten_id: HashMap<&str, &str> = HashMap::new();
    for (page, place) in pages.iter().zip(&places) {
        match place.standing {
            Standing::Same(_) => plan.warnings.hush(&page.key),
            Standing::Gone(_) => {
                plan.warnings.hush(&page.key);
                plan.warnings.add(Warn::LeftAlone, place.title.as_str());
                continue;
            }
            Standing::Edited(_) => {
                plan.warnings.hush(&page.key);
                plan.warnings.add(Warn::Edited, place.title.as_str());
            }
            _ => {}
        }
        if let Some(f) = &page.file {
            resolver.add_note(&f.rel, &place.title);
        }
        if let Some(id) = &page.notion {
            resolver.add_id(id, &place.title);
            kasten_id.insert(id, &place.id);
        }
        if let Role::Database(d) = page.role {
            let dir = &export.databases[d].dir;
            resolver.add_note(&format!("{dir}.csv"), &place.title);
            resolver.add_note(&format!("{dir}_all.csv"), &place.title);
        }
    }

    // The columns that hold files, which rows show on their pages.
    let shown: Vec<HashSet<usize>> = export
        .databases
        .iter()
        .map(|db| file_values(db, &resolver))
        .collect();
    for (db, files) in export.databases.iter().zip(&shown) {
        let path = format!("tags/{}.yaml", db.tag);
        let columns: Vec<notion_db::Column> = db
            .columns
            .iter()
            .enumerate()
            .filter(|(i, _)| !files.contains(i))
            .map(|(_, column)| column.clone())
            .collect();
        if ctx.vault.root().join(&path).exists() {
            // The same folder's earlier import made it.
            if ctx.before.is_none() {
                plan.warnings.add(Warn::TagKept, &db.tag);
            }
        } else if let Ok(text) = schema_yaml(&db.tag, &notion_db::schema(&columns)) {
            plan.tags.push(Written {
                path,
                text,
                ..Written::default()
            });
        }
    }
    let mut rows: Vec<Vec<&str>> = vec![Vec::new(); export.databases.len()];
    for (page, place) in pages.iter().zip(&places) {
        if let (Role::Row(d, _), false) = (page.role, matches!(place.standing, Standing::Gone(_))) {
            rows[d].push(&place.title);
        }
    }

    let now = ctx.now.stamp();
    for (i, (page, place)) in pages.iter().zip(&places).enumerate() {
        ctx.watch.step(ImportStage::Preparing, i, pages.len())?;
        let over = match &place.standing {
            Standing::New => None,
            Standing::Changed(e) => Some(e.written.clone()),
            _ => continue,
        };
        if over.is_none()
            && let Some(title) = export.title_of(page).filter(|t| loses_marks(t))
        {
            plan.warnings.add_words(Warn::Titles, &page.key, title);
        }
        let (body, tags, props) = match page.role {
            Role::Page => (
                page_body(page, &place.path, &place.title, &resolver),
                Vec::new(),
                None,
            ),
            Role::Database(d) => {
                let db = &export.databases[d];
                let list: String = rows[d].iter().map(|t| format!("- [[{t}]]\n")).collect();
                let intro = format!(
                    "The {} database: each row is a page tagged {}.\n\n",
                    db.title, db.tag
                );
                (format!("{intro}{list}"), Vec::new(), None)
            }
            Role::Row(d, r) => {
                let db = &export.databases[d];
                let row = notion_db::props(&db.columns, &db.rows[r], |id| {
                    kasten_id.get(id).map(|id| (*id).to_owned())
                });
                for detail in &row.inexact {
                    let words = format!("{}: {detail}", place.title);
                    plan.warnings.add_words(Warn::DateDetails, &page.key, words);
                }
                let mut lost = String::new();
                for (column, names) in &row.lost {
                    let names = names.join(", ");
                    let words = format!("{}: {column} {names}", place.title);
                    plan.warnings
                        .add_words(Warn::LostRelations, &page.key, words);
                    lost.push_str(&format!("**{column}:** {names}\n\n"));
                }
                let mut values = row.props;
                let mut body = String::new();
                for (i, column) in db.columns.iter().enumerate() {
                    if shown[d].contains(&i) {
                        values.remove(&column.key);
                        let raw = db.rows[r].get(i + 1).map_or("", |v| v.trim());
                        body.push_str(&shown_files(&column.name, raw));
                    }
                }
                let body = rewrite_body(
                    &body,
                    &place.path,
                    Some(&place.title),
                    parent_folder(&db.dir),
                    &resolver,
                );
                let text = page_body(page, &place.path, &place.title, &resolver);
                let text = without_values(&text, &db.headers);
                (
                    format!("{lost}{body}{text}"),
                    vec![db.tag.clone()],
                    Some(values),
                )
            }
        };
        let modified = page.file.as_ref().map(|f| f.modified);
        let time = modified.map_or(now.clone(), |m| stamp(m, ctx.now));
        let keys = Keys {
            id: &place.id,
            title: &place.title,
            kind: "page",
            created: &time,
            updated: &time,
            tags: &tags,
            parent: place.parent.map(|p| places[p].id.as_str()),
            props: props.as_ref(),
        };
        let text = with_keys(&page.text, &body, &keys, &page.key, &mut plan.warnings);
        plan.notes.push(Written {
            path: place.path.clone(),
            text,
            key: page.key.clone(),
            hash: page.hash.clone(),
            id: place.id.clone(),
            title: place.title.clone(),
            over,
        });
    }
    Ok(plan)
}

/// Every page's parent, title, path and id: those it has here already, or new ones.
fn places(ctx: &Context, names: &mut Names, pages: &[Page]) -> Vec<Place> {
    // Parents: the page whose sub-page folder a page is in.
    let by_children: HashMap<String, usize> = pages
        .iter()
        .enumerate()
        .filter(|(_, p)| !p.children.is_empty())
        .map(|(i, p)| (p.children.to_lowercase(), i))
        .collect();
    let parents: Vec<Option<usize>> = pages
        .iter()
        .enumerate()
        .map(|(i, p)| {
            by_children
                .get(&p.folder.to_lowercase())
                .copied()
                .filter(|&x| x != i)
        })
        .collect();
    let standings: Vec<Standing> = pages
        .iter()
        .map(|p| standing(ctx.before.as_ref(), &p.key))
        .collect();
    let wanted: Vec<(String, String)> = pages
        .iter()
        .zip(&parents)
        .zip(&standings)
        .map(|((page, parent), standing)| {
            let title = match standing {
                Standing::Same(e) | Standing::Edited(e) | Standing::Changed(e) => &e.title,
                _ => &page.wanted,
            };
            let label = parent.map(|i| pages[i].wanted.clone());
            (title.clone(), label.unwrap_or_default())
        })
        .collect();
    let titles = unique_titles(&wanted);
    let mut out: Vec<Place> = parents
        .iter()
        .zip(titles)
        .zip(standings)
        .map(|((parent, title), standing)| match &standing {
            Standing::Same(e) | Standing::Edited(e) | Standing::Changed(e) | Standing::Gone(e) => {
                Place {
                    parent: *parent,
                    title: e.title.clone(),
                    path: e.path.clone(),
                    id: e.id.clone(),
                    standing,
                }
            }
            Standing::New => Place {
                parent: *parent,
                title,
                path: String::new(),
                id: ulid_at(ctx.now.millis),
                standing,
            },
        })
        .collect();
    for i in depth_order(&parents) {
        if !out[i].path.is_empty() {
            continue;
        }
        let dir = match out[i].parent {
            Some(p) => out[p].path.trim_end_matches(".md").to_owned(),
            None => format!("{}/pages", ctx.folder),
        };
        out[i].path = names.free(ctx.vault, &dir, &out[i].title, ".md");
    }
    out
}

/// Pages in an order where each comes after its parent.
fn depth_order(parents: &[Option<usize>]) -> Vec<usize> {
    let depth = |mut i: usize| {
        let mut n = 0;
        while let Some(p) = parents[i] {
            n += 1;
            i = p;
            if n > parents.len() {
                break;
            }
        }
        n
    };
    let mut order: Vec<usize> = (0..parents.len()).collect();
    order.sort_by_key(|&i| (depth(i), i));
    order
}
