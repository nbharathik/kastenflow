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

/// Whether a file is called what a camera's or a program's picture is called.
fn is_photo(path: &std::path::Path) -> bool {
    path.extension().is_some_and(|ext| {
        ["jpg", "jpeg", "png"]
            .iter()
            .any(|one| ext.eq_ignore_ascii_case(one))
    })
}

/// The files of `pack` as a zip, at the top of the archive as they are in the document's folder.
pub(super) fn write_zip(pack: &PaperPack, file: &mut File) -> io::Result<()> {
    let mut zip = ZipWriter::new(file);
    for (name, content) in &pack.files {
        zip.start_file(name, SimpleFileOptions::default())?;
        match content {
            PaperFile::Text(text) => zip.write_all(text.as_bytes())?,
            // A photograph goes out without the place, the time and the camera.
            PaperFile::File(path) if is_photo(path) => {
                let bytes = std::fs::read(path)?;
                match slides_core::photo::clean(&bytes) {
                    Ok((_, plain)) => zip.write_all(&plain)?,
                    // LaTeX may still read what is not understood here, and the paper needs it.
                    Err(_) => zip.write_all(&bytes)?,
                }
            }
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

    #[test]
    fn a_photograph_goes_in_without_what_the_camera_wrote() {
        let dir = std::env::temp_dir().join(format!("kasten-pack-photo-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let segment = |marker: u8, data: &[u8]| {
            let mut out = vec![0xff, marker, 0, (data.len() + 2) as u8];
            out.extend(data);
            out
        };
        let photo = [
            vec![0xff, 0xd8],
            segment(0xe1, b"Exif\0\0MM\0\x2aGPS 48.8584 N"),
            segment(0xc0, &[8, 0, 1, 0, 1, 1, 1, 0x11, 0]),
            segment(0xda, &[1, 1, 0, 0, 63, 0]),
            vec![1, 2, 3, 0xff, 0xd9],
        ]
        .concat();
        std::fs::write(dir.join("a.JPG"), &photo).unwrap();
        std::fs::write(dir.join("b.png"), b"not one GPS").unwrap();
        let file = |name: &str| (name.to_owned(), PaperFile::File(dir.join(name)));
        let pack = PaperPack {
            files: vec![file("a.JPG"), file("b.png")],
            report: PackReport::default(),
        };
        let path = dir.join("paper.zip");
        write_zip(&pack, &mut File::create(&path).unwrap()).unwrap();
        let mut zip = zip::ZipArchive::new(File::open(&path).unwrap()).unwrap();
        let mut read = |name: &str| {
            let mut bytes = Vec::new();
            zip.by_name(name).unwrap().read_to_end(&mut bytes).unwrap();
            bytes
        };
        let out = read("a.JPG");
        assert!(out.starts_with(&[0xff, 0xd8]) && out.ends_with(&[1, 2, 3, 0xff, 0xd9]));
        assert!(!out.windows(3).any(|w| w == b"GPS"));
        assert_eq!(
            read("b.png"),
            b"not one GPS",
            "what is no picture goes in as it is"
        );
        let _ = std::fs::remove_dir_all(&dir);
    }
}
