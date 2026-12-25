//! Project bundles: planning and exporting a project with what it uses, and
//! importing one (the import itself is `import`'s, for a folder that holds a
//! bundle's manifest). Exporting reads the vault and writes a folder outside it:
//! no commit is made and nothing in the vault changes.

mod collect;
mod uses;

use std::path::Path;

use super::Kasten;
use crate::bundle::{self, BundleExported, BundlePlan};
use crate::error::Result;
use crate::time::Instant;

/// Whether a file of a bundle is what the app keeps beside another one.
fn is_sidecar(path: &str) -> bool {
    path.contains("/.meta/") || path.ends_with(".highlights.json")
}

impl Kasten {
    /// What exporting the project in `projects/<project>/` would put in a bundle, and
    /// which of the project's files nothing in it links to (`BundlePlan::unlinked`).
    pub fn plan_export(&self, project: &str) -> Result<BundlePlan> {
        Ok(collect::collect(self, project, false)?.plan())
    }

    /// Writes the bundle of the project in `projects/<project>/` into `dest`, a folder
    /// that is new or empty and outside the vault. The manifest goes in last. The
    /// project's files that nothing in it links to go along.
    pub fn export_project(
        &self,
        project: &str,
        dest: &Path,
        now: Instant,
    ) -> Result<BundleExported> {
        self.export_project_with(project, dest, true, now)
    }

    /// `export_project`, where the project's files that nothing in it links to go
    /// along only when `unlinked` is set; else the bundle says that they were left out.
    pub fn export_project_with(
        &self,
        project: &str,
        dest: &Path,
        unlinked: bool,
        now: Instant,
    ) -> Result<BundleExported> {
        let mut collected = collect::collect(self, project, unlinked)?;
        let left_out = collected.unlinked.iter().filter(|f| !is_sidecar(&f.path));
        match left_out.count() {
            0 => {}
            1 => collected
                .outside
                .push("1 file of the project that no page links to was left out".to_owned()),
            n => collected.outside.push(format!(
                "{n} files of the project that no page links to were left out"
            )),
        }
        bundle::write_export(&collected, self.root(), dest, now)
    }
}
