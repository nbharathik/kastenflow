//! A folder of notes as a KastenFlow project, whichever app they came from:
//!
//! - notes become pages, their places a page tree: a folder's own note
//!   (`Travel/Travel`, or `Travel` beside the folder) is its page, else a
//!   page listing what is in it is made;
//! - notes that are days become journal days, added to days already here;
//! - titles come from `title:` or the name, made unique in the import;
//! - links follow what they point at, inline `#tags` join the note's tags;
//! - attachments go to `assets/<project>/`, PDFs to `sources/`, canvases
//!   to the project's boards.

use std::collections::{HashMap, HashSet};

use super::again::{Standing, standing};
use super::canvas;
use super::files::place_files;
use super::front::{Keys, own_aliases, own_title, with_keys};
use super::front_links::with_links;
use super::journal::journal_days;
use super::markdown::{inline_tags, without_title};
use super::mend::{linked_blocks, take_blocks};
use super::page_tree::{Page, hush_known, name_pages, page_tree};
use super::plan::{
    Board, Context, Gathered, Names, Note, Plan, Written, loses_marks, parent_folder, stamp,
};
use super::resolve::{Resolver, Target, rewrite_body};
use super::walk::stem_of;
use super::warnings::{Warn, Warnings};
use super::watch::ImportStage;
use crate::error::Result;
use crate::frontmatter::split;
use crate::journal_path::day_file;
use crate::note::content_hash;

pub(crate) fn plan(ctx: &Context, gathered: Gathered, warnings: Warnings) -> Result<Plan> {
    let mut plan = Plan {
        warnings,
        ..Plan::default()
    };
    let mut names = Names::default();
    let mut resolver = Resolver::default();
    let Gathered {
        notes,
        boards,
        files,
    } = gathered;
    place_files(ctx, &mut names, &files, &mut resolver, &mut plan)?;

    let (days, notes): (Vec<Note>, Vec<Note>) = notes.into_iter().partition(|n| n.day.is_some());
    let mut pages = page_tree(notes);
    for page in &mut pages {
        page.standing = standing(ctx.before.as_ref(), &page.key());
    }
    name_pages(ctx, &mut names, &mut pages);
    tell_titles(&pages, &mut plan.warnings);
    for page in &pages {
        if let (Some(note), false) = (&page.note, matches!(page.standing, Standing::Gone(_))) {
            resolver.add_named(note, &page.title);
        }
    }
    for note in &days {
        resolver.add_named(note, note.day.as_deref().unwrap_or_default());
    }
    for (note, title) in pages
        .iter()
        .filter_map(|p| Some((p.note.as_ref()?, p.title.as_str())))
    {
        for alias in note
            .aliases
            .iter()
            .chain(&own_aliases(split(&note.text).prefix))
        {
            resolver.add_alias(alias, title);
        }
    }
    let boards = place_boards(ctx, &mut names, &boards, &mut resolver, &mut plan);
    hush_known(&pages, &mut plan.warnings);
    let blocks = find_blocks(&pages, &days, &mut resolver, &mut plan.warnings);

    // Board cards name notes and files by their path in the source.
    let mut moved = resolver.moved_files();
    for page in &pages {
        if let Some(note) = &page.note {
            moved.insert(note.key.to_lowercase(), page.path.clone());
        }
    }
    for note in &days {
        let date = note.day.as_deref().unwrap_or_default();
        moved.insert(note.key.to_lowercase(), day_file(None, date));
    }
    write_pages(ctx, &pages, &blocks, &resolver, &mut plan)?;
    plan.days = journal_days(ctx, days, &blocks, &resolver, &mut plan.warnings);
    for (board, path, over) in boards {
        moved.insert(board.rel.to_lowercase(), path.clone());
        let title = stem_of(&board.rel).to_owned();
        match canvas::board(
            &board.text,
            &path,
            &title,
            &moved,
            &resolver,
            &mut plan.warnings,
        ) {
            Some(text) => plan.boards.push(Written {
                hash: content_hash(&board.text),
                key: board.rel,
                title,
                path,
                text,
                over,
                ..Written::default()
            }),
            None => plan.warnings.add(Warn::BadBoard, board.rel),
        }
    }
    Ok(plan)
}

/// Names the new pages whose own title holds what a link cannot.
fn tell_titles(pages: &[Page], warnings: &mut Warnings) {
    for page in pages.iter().filter(|p| p.standing == Standing::New) {
        let Some(note) = &page.note else {
            continue;
        };
        let title = own_title(split(&note.text).prefix).unwrap_or_else(|| note.name().to_owned());
        if loses_marks(&title) {
            warnings.add_words(Warn::Titles, &note.key, title);
        }
    }
}

/// The boards that come in, each with its place and, when it is written
/// anew, the hash of what is there.
fn place_boards(
    ctx: &Context,
    names: &mut Names,
    boards: &[Board],
    resolver: &mut Resolver,
    plan: &mut Plan,
) -> Vec<(Board, String, Option<String>)> {
    let mut out = Vec::new();
    for board in boards {
        let (path, over) = match standing(ctx.before.as_ref(), &board.rel) {
            Standing::New => {
                let dir = format!("{}/boards", ctx.folder);
                let path = names.free(ctx.vault, &dir, stem_of(&board.rel), ".canvas");
                (path, None)
            }
            Standing::Changed(e) => (e.path, Some(e.written)),
            Standing::Same(e) => {
                resolver.add_board(&board.rel, &e.path);
                continue;
            }
            Standing::Edited(e) => {
                resolver.add_board(&board.rel, &e.path);
                plan.warnings.add(Warn::Edited, stem_of(&board.rel));
                continue;
            }
            Standing::Gone(_) => {
                plan.warnings.add(Warn::LeftAlone, stem_of(&board.rel));
                continue;
            }
        };
        resolver.add_board(&board.rel, &path);
        out.push((board.clone(), path, over));
    }
    out
}

/// The block ids links name, for each note by its title (lowercase). Tells
/// the resolver the words of each.
fn find_blocks(
    pages: &[Page],
    days: &[Note],
    resolver: &mut Resolver,
    warnings: &mut Warnings,
) -> HashMap<String, HashSet<String>> {
    let titled: Vec<(&Note, &str)> = pages
        .iter()
        .filter_map(|p| Some((p.note.as_ref()?, p.title.as_str())))
        .chain(
            days.iter()
                .map(|n| (n, n.day.as_deref().unwrap_or_default())),
        )
        .collect();
    let mut wanted: HashMap<String, HashSet<String>> = HashMap::new();
    let mut links: Vec<(&str, String, String)> = Vec::new();
    for (note, title) in &titled {
        for (target, id) in linked_blocks(split(&note.text).body) {
            let to = if target.trim().is_empty() {
                Some((*title).to_owned())
            } else {
                match resolver.wiki(&target, &note.folder) {
                    Some(Target::Note(title)) => Some(title.clone()),
                    _ => None,
                }
            };
            if let Some(to) = to {
                let to = to.to_lowercase();
                wanted.entry(to.clone()).or_default().insert(id.clone());
                links.push((&note.key, to, id));
            }
        }
    }
    let mut found: HashSet<(String, String)> = HashSet::new();
    for (note, title) in &titled {
        let key = title.to_lowercase();
        let Some(ids) = wanted.get(&key) else {
            continue;
        };
        for (id, words) in take_blocks(split(&note.text).body, ids).1 {
            if words.is_empty() {
                continue;
            }
            resolver.add_block(title, &id, &words);
            found.insert((key.clone(), id));
        }
    }
    for (source, title, id) in links {
        let there = found.contains(&(title, id));
        warnings.add(
            if there {
                Warn::BlockLinks
            } else {
                Warn::LostBlocks
            },
            source,
        );
    }
    wanted
}

/// A note's body as it goes in: without a heading that repeats its title,
/// without the ids of blocks, its links following where things went.
pub(super) fn body_of(
    note: &Note,
    title: &str,
    path: &str,
    blocks: &HashMap<String, HashSet<String>>,
    resolver: &Resolver,
) -> String {
    let parts = split(&note.text);
    let wanted = own_title(parts.prefix).unwrap_or_else(|| note.name().to_owned());
    let body = without_title(parts.body, &wanted);
    let body = without_title(&body, note.name());
    let body = match blocks.get(&title.to_lowercase()) {
        Some(ids) => take_blocks(&body, ids).0,
        None => body,
    };
    rewrite_body(&body, path, Some(title), &note.folder, resolver)
}

pub(super) fn joined(mut tags: Vec<String>, more: &[String]) -> Vec<String> {
    let mut seen: HashSet<String> = tags.iter().map(|t| t.to_lowercase()).collect();
    for tag in more {
        if seen.insert(tag.to_lowercase()) {
            tags.push(tag.clone());
        }
    }
    tags
}

fn write_pages(
    ctx: &Context,
    pages: &[Page],
    blocks: &HashMap<String, HashSet<String>>,
    resolver: &Resolver,
    plan: &mut Plan,
) -> Result<()> {
    let page_of: HashMap<&str, &Page> = pages
        .iter()
        .filter_map(|p| p.folder_of.as_deref().map(|f| (f, p)))
        .collect();
    let parent_of = |p: &Page| {
        let folder = p
            .folder_of
            .as_deref()
            .map_or(p.folder.as_str(), parent_folder);
        page_of.get(folder).copied()
    };
    // What each folder's page lists.
    let mut children: HashMap<&str, Vec<&str>> = HashMap::new();
    for page in pages {
        if let Some(parent) = parent_of(page)
            && !matches!(page.standing, Standing::Gone(_))
        {
            children.entry(&parent.path).or_default().push(&page.title);
        }
    }
    let now = ctx.now.stamp();
    for (i, page) in pages.iter().enumerate() {
        ctx.watch.step(ImportStage::Preparing, i, pages.len())?;
        if !page.comes() {
            continue;
        }
        let parent = parent_of(page).map(|p| p.id.as_str());
        let source = page.key();
        let (text, hash) = match &page.note {
            Some(note) => {
                let note = with_links(note, &page.path, resolver, &mut plan.warnings);
                let note = note.as_ref();
                let body = body_of(note, &page.title, &page.path, blocks, resolver);
                let tags = joined(note.tags.clone(), &inline_tags(&body));
                let updated = stamp(note.updated, ctx.now);
                let created = note
                    .created
                    .map_or(updated.clone(), |t| stamp(Some(t), ctx.now));
                let keys = Keys {
                    id: &page.id,
                    title: &page.title,
                    kind: "page",
                    created: &created,
                    updated: &updated,
                    tags: &tags,
                    parent,
                    props: Some(&note.props),
                };
                let text = with_keys(&note.text, &body, &keys, &source, &mut plan.warnings);
                (text, note.hash.clone())
            }
            None => {
                let mut listed = children
                    .get(page.path.as_str())
                    .cloned()
                    .unwrap_or_default();
                listed.sort_by_key(|t| t.to_lowercase());
                let body: String = listed.iter().map(|t| format!("- [[{t}]]\n")).collect();
                let keys = Keys {
                    id: &page.id,
                    title: &page.title,
                    kind: "page",
                    created: &now,
                    updated: &now,
                    tags: &[],
                    parent,
                    props: None,
                };
                let text = with_keys("", &body, &keys, &source, &mut plan.warnings);
                (text, String::new())
            }
        };
        plan.notes.push(Written {
            path: page.path.clone(),
            text,
            hash,
            id: page.id.clone(),
            title: page.title.clone(),
            over: match &page.standing {
                Standing::Changed(e) => Some(e.written.clone()),
                _ => None,
            },
            key: source,
        });
    }
    Ok(())
}
