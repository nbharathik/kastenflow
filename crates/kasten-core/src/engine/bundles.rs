//! Project bundles: planning and exporting a project with what it uses, and
//! importing one (the import itself is `import`'s, for a folder that holds a
//! bundle's manifest). Exporting reads the vault and writes a folder outside it:
//! no commit is made and nothing in the vault changes.

mod collect;
mod unlinked;
mod uses;

use std::path::Path;

use super::Kasten;
use crate::bundle::{self, BundleExported, BundlePlan, ExportOptions};
use crate::error::Result;
use crate::time::Instant;

impl Kasten {
    /// What exporting the project in `projects/<project>/` would put in a bundle.
    pub fn plan_export(&self, project: &str) -> Result<BundlePlan> {
        Ok(collect::collect(self, project)?.plan())
    }

    /// Writes the bundle of the project in `projects/<project>/` into `dest`, a folder
    /// that is new or empty and outside the vault. The manifest goes in last.
    pub fn export_project(
        &self,
        project: &str,
        dest: &Path,
        now: Instant,
    ) -> Result<BundleExported> {
        self.export_project_with(project, dest, ExportOptions::default(), now)
    }

    /// `export_project` with what the person chose for it.
    pub fn export_project_with(
        &self,
        project: &str,
        dest: &Path,
        options: ExportOptions,
        now: Instant,
    ) -> Result<BundleExported> {
        let mut collected = collect::collect(self, project)?;
        if options.unlinked {
            collected = collected.with_unlinked();
        }
        bundle::write_export(&collected, self.root(), dest, now)
    }
}
