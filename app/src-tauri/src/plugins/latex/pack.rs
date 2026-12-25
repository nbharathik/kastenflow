//! A paper packed to hand in: first what there is to look at, then one zip in
//! the Downloads folder. What goes in is decided by the core
//! (`Kasten::pack_paper`); the vault is only read.

use std::fs::File;
use std::io::{self, Write};

use kasten_core::latex::pack::PackReport;
use kasten_core::{PaperFile, PaperPack};
use tauri::{AppHandle, Manager, State};
use zip::ZipWriter;
use zip::write::SimpleFileOptions;

use crate::downloads::write_with;
use crate::open_vault::OpenVault;
use crate::plugins;

/// What a pack of the document in `folder` would hold, and what to look at first.
#[tauri::command(async)]
pub fn latex_pack_check(
    app: AppHandle,
    vault: State<'_, OpenVault>,
    folder: String,
) -> Result<PackReport, String> {
    plugins::require(&app, "latex")?;
    vault
        .run(|k| k.pack_paper(&folder, false))
        .map(|p| p.report)
}

/// Writes the pack to the Downloads folder; returns where it went.
#[tauri::command(async)]
pub fn latex_pack_save(
    app: AppHandle,
    vault: State<'_, OpenVault>,
    folder: String,
    without_comments: bool,
) -> Result<String, String> {
    plugins::require(&app, "latex")?;
    let pack = vault.run(|k| k.pack_paper(&folder, without_comments))?;
    let dir = app
        .path()
        .download_dir()
        .map_err(|_| "This computer has no Downloads folder to save to".to_owned())?;
    let name = folder
        .trim_end_matches('/')
        .rsplit('/')
        .next()
        .unwrap_or("Paper");
    write_with(&dir, &format!("{name}.zip"), |file| write_zip(&pack, file))
        .map(|path| path.to_string_lossy().into_owned())
        .map_err(|err| format!("The zip could not be saved: {err}"))
}

/// The files of `pack` as a zip, at the top of the archive as they are in the document's folder.
pub(super) fn write_zip(pack: &PaperPack, file: &mut File) -> io::Result<()> {
    let mut zip = ZipWriter::new(file);
    for (name, content) in &pack.files {
        zip.start_file(name, SimpleFileOptions::default())?;
        match content {
            PaperFile::Text(text) => zip.write_all(text.as_bytes())?,
            // Copied as it is read: a paper can have large pictures.
            PaperFile::File(path) => {
                io::copy(&mut File::open(path)?, &mut zip)?;
            }
        }
    }
    zip.finish()?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use std::io::Read;

    use super::*;

    #[test]
    fn the_zip_holds_each_file_where_it_is_in_the_document() {
        let dir = std::env::temp_dir().join(format!("kasten-pack-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let picture = dir.join("a.pdf");
        std::fs::write(&picture, b"%PDF-").unwrap();
        let pack = PaperPack {
            files: vec![
                ("figs/a.pdf".to_owned(), PaperFile::File(picture)),
                ("main.tex".to_owned(), PaperFile::Text("words".to_owned())),
            ],
            report: PackReport::default(),
        };
        let path = dir.join("paper.zip");
        write_zip(&pack, &mut File::create(&path).unwrap()).unwrap();
        let mut zip = zip::ZipArchive::new(File::open(&path).unwrap()).unwrap();
        let mut read = |name: &str| {
            let mut text = String::new();
            zip.by_name(name)
                .unwrap()
                .read_to_string(&mut text)
                .unwrap();
            text
        };
        assert_eq!(
            (read("figs/a.pdf"), read("main.tex")),
            ("%PDF-".into(), "words".into())
        );
        let _ = std::fs::remove_dir_all(&dir);
    }
}
