//! Moving notes in from other tools. An import reads a folder, works out
//! everything it will write (`plan_import` shows that without writing), then
//! writes it all as one commit into a project of its own, so `undo_commit`
//! takes it back. The folder is only read.
//!
//! - An Obsidian vault, or any folder of Markdown: folders become a page
//!   tree, daily notes journal days, canvases boards; attachments go to
//!   `assets/`, PDFs to `sources/`. Notes kept as HTML, plain text or
//!   TextBundles (Apple Notes, Bear) come along.
//! - A Logseq graph (`journals/`, `pages/`) and a Roam export (JSON): the
//!   outline as pages that read as text (`outline`), their days, to-dos,
//!   properties and links to blocks.
//! - A Notion export (Markdown & CSV, unzipped): pages and sub-pages, with
//!   databases as tags whose schemas hold their columns.
//! - An Evernote export (`.enex`): notes with their pictures, dates and tags.
//! - A Heptabase backup (`All-Data.json`): cards, whiteboards with their
//!   cards where they were, and journal days.
//! - A KastenFlow project bundle (a folder with `kastenflow-bundle.json`): the
//!   project, with the files it uses, comes back as it was, and the plan says
//!   what was settled because the vault has the same thing already (`conflicts`).
//!
//! What an import wrote is remembered (`again`), so the same folder brings
//! in only what is new the next time.

mod again;
mod apply;
mod base64;
mod canvas;
mod compose;
mod csv;
mod days;
mod enml;
mod evernote;
mod evernote_tasks;
mod evernote_xml;
mod files;
mod folder;
mod front;
mod front_links;
mod held;
mod heptabase;
mod heptabase_board;
mod highlight;
mod html_more;
mod journal;
mod load;
mod logseq;
mod logseq_text;
mod markdown;
mod md5;
mod mend;
mod names;
mod notion;
mod notion_body;
mod notion_choices;
mod notion_dates;
mod notion_db;
mod notion_links;
mod notion_numbers;
mod notion_read;
mod notion_rows;
mod notion_tell;
mod outline;
mod outline_text;
mod page_tree;
mod pages;
mod plan;
mod prose;
mod prosemirror;
mod report;
mod resolve;
mod roam;
mod types;
pub(crate) use markdown::relative;
pub(crate) mod unfinished;
mod walk;
mod warnings;
pub(crate) mod watch;

use std::path::Path;

use crate::bundle;
use crate::engine::{Change, Kasten};
use crate::error::{Error, Result};
use crate::history::Actor;
use crate::slug::slugify;
use crate::time::Instant;

pub(crate) use markdown::{Link, link_path, percent_decode, rewrite_links, without_title};
pub(crate) use plan::{clean_title, in_words, plural};
pub(crate) use prose::{code_spans, lines};
pub(crate) use report::report_text;
pub use types::{
    ImportConflict, ImportConflictKind, ImportKind, ImportOptions, ImportSummary, Imported,
    ImportedBefore,
};
use watch::Watch;
pub use watch::{ImportProgress, ImportStage};

/// A folder name a program made, not a person: Notion's `Export-…`, or
/// one with a long run of hex digits (an id).
fn machine_made(name: &str) -> bool {
    let longest = name
        .split(|c: char| !c.is_ascii_hexdigit())
        .map(str::len)
        .max()
        .unwrap_or(0);
    name.starts_with("Export-") || longest >= 12
}

impl Kasten {
    /// What importing `source` would write, without writing anything.
    pub fn plan_import(
        &self,
        source: &Path,
        options: &ImportOptions,
        now: Instant,
    ) -> Result<ImportSummary> {
        self.plan_import_watched(source, options, now, &|_| true)
    }

    /// `plan_import`, telling `go_on` how far it is; false stops it.
    pub fn plan_import_watched(
        &self,
        source: &Path,
        options: &ImportOptions,
        now: Instant,
        go_on: &dyn Fn(ImportProgress) -> bool,
    ) -> Result<ImportSummary> {
        self.take_back_import();
        let watch = Watch {
            what: "import",
            go_on,
        };
        if let Some(root) = self.bundle_folder(source, options)? {
            return Ok(bundle::prepare(self, &root, now, &watch)?.summary);
        }
        Ok(self.make_plan(source, options, now, &watch)?.summary())
    }

    /// Imports `source` into a project, as one commit.
    pub fn import(
        &self,
        actor: &Actor,
        source: &Path,
        options: &ImportOptions,
        now: Instant,
    ) -> Result<Imported> {
        self.import_watched(actor, source, options, now, &|_| true)
    }

    /// `import`, telling `go_on` how far it is; false stops it with nothing
    /// written, until the last file is in place.
    pub fn import_watched(
        &self,
        actor: &Actor,
        source: &Path,
        options: &ImportOptions,
        now: Instant,
        go_on: &dyn Fn(ImportProgress) -> bool,
    ) -> Result<Imported> {
        self.take_back_import();
        let watch = Watch {
            what: "import",
            go_on,
        };
        if let Some(root) = self.bundle_folder(source, options)? {
            let prepared = bundle::prepare(self, &root, now, &watch)?;
            let done = self.apply_committing(actor, "import", false, now.millis, &[], |vault| {
                Ok(Change {
                    value: (),
                    paths: bundle::write_import(vault, &prepared, &watch)?,
                    message: prepared.message.clone(),
                })
            });
            unfinished::end(self.vault());
            let ((), commit) = done?;
            return Ok(Imported {
                summary: prepared.summary,
                commit,
            });
        }
        let plan = self.make_plan(source, options, now, &watch)?;
        let summary = plan.summary();
        if plan.nothing_new() {
            return Ok(Imported {
                summary,
                commit: None,
            });
        }
        let message = plan.message();
        let done = self.apply_committing(actor, "import", false, now.millis, &[], |vault| {
            let paths = apply::write(vault, &plan, now, &watch)?;
            Ok(Change {
                value: (),
                paths,
                message,
            })
        });
        // Written, or put back: either way it was not cut short.
        unfinished::end(self.vault());
        let ((), commit) = done?;
        Ok(Imported { summary, commit })
    }

    fn make_plan(
        &self,
        source: &Path,
        options: &ImportOptions,
        now: Instant,
        watch: &Watch,
    ) -> Result<plan::Plan> {
        let source = walk::check_source(self.root(), source)?;
        let walk::Found { files, skipped } = source.files()?;
        if files.is_empty() {
            return Err(Error::Invalid(format!(
                "Nothing to import in {}: it has no notes or files",
                source.named.display()
            )));
        }
        let kind = options
            .kind
            .unwrap_or_else(|| walk::detect(&source.root, &files));
        // A bundle is planned by `bundle_folder`'s caller; this is a folder without its manifest.
        if kind == ImportKind::Bundle {
            return Err(no_manifest());
        }
        let mut warnings = warnings::Warnings::default();
        for (link, rel) in skipped {
            let why = if link {
                warnings::Warn::Elsewhere
            } else {
                warnings::Warn::Hidden
            };
            warnings.add(why, rel);
        }
        for rel in &options.left_out {
            warnings.add(warnings::Warn::Elsewhere, rel);
        }
        let loaded = load::load(files, kind, watch, &mut warnings)?;
        let read = match kind {
            ImportKind::Notion => Read::Notion(notion_read::read(loaded)?),
            ImportKind::Heptabase => Read::Heptabase(heptabase::read(&source.root)?),
            ImportKind::Logseq => Read::Pages(logseq::gather(&source.root, loaded, &mut warnings)),
            ImportKind::Roam => Read::Pages(roam::gather(loaded, &mut warnings)?),
            ImportKind::Evernote => Read::Pages(evernote::gather(loaded, &mut warnings)?),
            _ => Read::Pages(folder::gather(&source.root, kind, loaded, &mut warnings)),
        };
        let seen = match &read {
            Read::Pages(gathered) => gathered.seen(),
            Read::Notion(export) => export.seen(),
            Read::Heptabase(backup) => backup.seen(),
        };
        watch.step(ImportStage::Preparing, 0, seen.len())?;

        let name = source.name();
        let given = options
            .project
            .as_deref()
            .map(str::trim)
            .filter(|p| !p.is_empty());
        let before = again::find(self, kind, &seen, given)?;
        let (project, folder) = match &before {
            Some(before) => (before.project.clone(), before.folder.clone()),
            None => {
                let project = given.map(str::to_owned).unwrap_or_else(|| {
                    Some(name.clone())
                        .filter(|n| !machine_made(n))
                        .unwrap_or_else(|| kind.default_project().to_owned())
                });
                let slug = self.free_project_slug(&slugify(&project));
                (project, format!("projects/{slug}"))
            }
        };
        let index = self.index();
        let id_taken = |id: &str| index.by_id(id).ok().flatten().is_some();
        let ctx = plan::Context {
            vault: self.vault(),
            kind,
            name,
            project,
            folder,
            now,
            id_taken: &id_taken,
            before,
            watch,
        };
        let mut plan = match read {
            Read::Pages(gathered) => pages::plan(&ctx, gathered, warnings)?,
            Read::Notion(export) => notion::plan(&ctx, &export, warnings)?,
            Read::Heptabase(backup) => heptabase::plan(&ctx, &backup, warnings)?,
        };
        report::finish(&ctx, &mut plan);
        Ok(plan)
    }

    /// The folder to import when it is a KastenFlow bundle: it holds the manifest, and the
    /// person did not say it is something else. Refused when it is not a fit folder; when
    /// the person says it is a bundle and it has no manifest, that is said.
    fn bundle_folder(
        &self,
        source: &Path,
        options: &ImportOptions,
    ) -> Result<Option<std::path::PathBuf>> {
        if options.kind.is_some_and(|kind| kind != ImportKind::Bundle) {
            return Ok(None);
        }
        let source = walk::check_source(self.root(), source)?;
        let is_bundle = source.root.join(bundle::MANIFEST_FILE).is_file() && source.file.is_none();
        if options.kind == Some(ImportKind::Bundle) && !is_bundle {
            return Err(no_manifest());
        }
        Ok(is_bundle.then_some(source.root))
    }

    /// A project folder name free both in `projects/` and in `assets/`.
    pub(crate) fn free_project_slug(&self, base: &str) -> String {
        free_project_slug(self.root(), base)
    }
}

/// What was read, each kind in the shape its planner takes.
enum Read {
    Pages(plan::Gathered),
    Notion(notion_read::Export),
    Heptabase(heptabase::Backup),
}

fn no_manifest() -> Error {
    Error::Invalid(format!(
        "This folder is not a KastenFlow bundle: it has no {}",
        bundle::MANIFEST_FILE
    ))
}

/// `Kasten::free_project_slug` for the vault at `root`.
pub(crate) fn free_project_slug(root: &Path, base: &str) -> String {
    // Anything there takes the name, a link that leads nowhere too.
    let free = |slug: &str| {
        ["projects", "assets"]
            .iter()
            .all(|top| std::fs::symlink_metadata(root.join(top).join(slug)).is_err())
    };
    (1..=100_000u32)
        .map(|n| {
            if n == 1 {
                base.to_owned()
            } else {
                format!("{base}-{n}")
            }
        })
        .find(|slug| free(slug))
        // A hundred thousand projects of one name are taken: the next number, which the caller's own check of the folder
        // will refuse if it is somehow taken too.
        .unwrap_or_else(|| format!("{base}-100001"))
}
