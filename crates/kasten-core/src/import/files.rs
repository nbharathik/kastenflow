//! Where an import's files go: attachments to `assets/<project>/`, PDFs to
//! `sources/` (the same bytes already there are used again), and the
//! project's own page, which says where its notes came from.

use std::fs;

use super::again::{Standing, standing};
use super::plan::{
    Attachment, Bytes, Context, Copied, Names, Pdf, Plan, Written, asset_path, project_body,
};
use super::resolve::Resolver;
use super::walk::stem_of;
use crate::error::Result;
use crate::frontmatter::set_key;
use crate::id::ulid_at;
use crate::slug::slugify;
use crate::sources::sidecar_of;

/// Finds each file its place, tells the resolver, and adds to `plan` those
/// that are not here yet.
pub(crate) fn place_files(
    ctx: &Context,
    names: &mut Names,
    files: &[Attachment],
    resolver: &mut Resolver,
    plan: &mut Plan,
) -> Result<()> {
    for f in files {
        match standing(ctx.before.as_ref(), &f.rel) {
            Standing::Gone(_) => continue,
            Standing::Same(e) | Standing::Changed(e) | Standing::Edited(e)
                if same_bytes(ctx, &e.path, &f.from) =>
            {
                resolver.add_file(&f.rel, &e.path);
                continue;
            }
            _ => {}
        }
        if f.rel.to_lowercase().ends_with(".pdf") {
            let pdf = pdf_plan(ctx, names, &f.rel, &f.from)?;
            resolver.add_file(&f.rel, &pdf.path);
            plan.pdfs.push(pdf);
        } else {
            let path = asset_path(ctx, names, &f.rel);
            resolver.add_file(&f.rel, &path);
            plan.copies.push(Copied {
                path,
                from: f.from.clone(),
                key: f.rel.clone(),
            });
        }
    }
    Ok(())
}

/// Whether the vault file at `path` holds just what the folder's file does.
fn same_bytes(ctx: &Context, path: &str, from: &Bytes) -> bool {
    let ours = ctx.vault.root().join(path);
    let sizes_differ = match (from, fs::metadata(&ours)) {
        (Bytes::File(file), Ok(here)) => fs::metadata(file).is_ok_and(|m| m.len() != here.len()),
        _ => false,
    };
    !sizes_differ && fs::read(&ours).is_ok_and(|here| from.read().is_ok_and(|b| b == here))
}

/// A PDF's place in `sources/`: the one with the same bytes, or a free name.
fn pdf_plan(ctx: &Context, names: &mut Names, rel: &str, from: &Bytes) -> Result<Pdf> {
    let title = stem_of(rel);
    let slug = slugify(title);
    let pdf = |path: String, reuse: bool| Pdf {
        path,
        from: from.clone(),
        title: title.to_owned(),
        key: rel.to_owned(),
        reuse,
    };
    let mut bytes: Option<Vec<u8>> = None;
    for n in 1.. {
        let path = if n == 1 {
            format!("sources/{slug}.pdf")
        } else {
            format!("sources/{slug}-{n}.pdf")
        };
        let full = ctx.vault.root().join(&path);
        if full.exists() {
            let ours = match &bytes {
                Some(b) => b,
                None => bytes.insert(from.read()?),
            };
            if fs::read(&full)? == *ours {
                return Ok(pdf(path, true));
            }
            continue;
        }
        let sidecar = ctx.vault.root().join(sidecar_of(&path)?);
        if sidecar.exists() || !names.claim(&path) {
            continue;
        }
        return Ok(pdf(path, false));
    }
    unreachable!("names run out only after usize::MAX files")
}

/// The project's page, saying where its notes came from.
pub(crate) fn project_page(ctx: &Context, counts: &[String]) -> Written {
    let now = ctx.now.stamp();
    let id = ulid_at(ctx.now.millis);
    let mut prefix = String::new();
    for (key, value) in [
        ("id", id.clone()),
        ("title", ctx.project.clone()),
        ("type", "project".to_owned()),
        ("created", now.clone()),
        ("updated", now.clone()),
    ] {
        prefix = set_key(&prefix, key, Some(&value), "\n");
    }
    Written {
        path: format!("{}/_project.md", ctx.folder),
        text: format!("{prefix}{}", project_body(ctx.kind, &ctx.now.day(), counts)),
        id,
        title: ctx.project.clone(),
        ..Written::default()
    }
}
