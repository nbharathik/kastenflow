//! `--previews`: a picture of each object the import kept as it was (a chart, a diagram, a
//! freeform ...). LibreOffice draws the file to a PDF, `pdftoppm` draws each page that has such an
//! object to a picture, and the box of the object is cut out of it. LibreOffice opens the file
//! itself, so this is only done when asked for, and neither program gets more of the environment
//! than it needs to run.

use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::time::{Duration, Instant};

use slides_core::{Deck, Element};
use slides_pptx::import::{MediaFile, crop_preview};
use slides_render::profile::{self, Slot};
use slides_render::{find_program, private};

/// Pixels to a slide unit in the pictures cut from the pages.
const SCALE: f64 = 2.0;
/// The most a program is given to draw a file.
const WAIT: Duration = Duration::from_secs(180);
/// What the programs get of the environment (in capitals: Windows ignores case), with the locale and the XDG folders:
/// where programs, fonts, settings and temporary files are, and the language.
const NEEDED: [&str; 23] = [
    "PATH",
    "PATHEXT",
    "SYSTEMROOT",
    "SYSTEMDRIVE",
    "WINDIR",
    "COMSPEC",
    "PROGRAMFILES",
    "PROGRAMFILES(X86)",
    "PROGRAMDATA",
    "APPDATA",
    "LOCALAPPDATA",
    "USERPROFILE",
    "USERNAME",
    "HOME",
    "USER",
    "LOGNAME",
    "TEMP",
    "TMP",
    "TMPDIR",
    "LANG",
    "LANGUAGE",
    "FONTCONFIG_FILE",
    "FONTCONFIG_PATH",
];

/// A kept object that has no picture yet: its slide (by place), its id and its box.
struct Target {
    slide: usize,
    id: String,
    rect: (f64, f64, f64, f64),
}

fn collect(list: &[Element], slide: usize, out: &mut Vec<Target>) {
    for e in list {
        if let Element::Raw(r) = e
            && r.preview.is_none()
            && let Some(rect) = r.base.rect()
        {
            out.push(Target {
                slide,
                id: r.base.id.clone(),
                rect,
            });
        }
        collect(e.children(), slide, out);
    }
}

fn needed(name: &str) -> bool {
    let name = name.to_ascii_uppercase();
    NEEDED.contains(&name.as_str()) || name.starts_with("LC_") || name.starts_with("XDG_")
}

/// The start of a command for `program`, which works in the private folder `dir`, sees no more of the environment than
/// it needs, and is the first of a group of its own, so that what it starts can be ended with it.
fn command(program: &Path, dir: &Path) -> Command {
    let mut command = Command::new(program);
    command
        .current_dir(dir)
        .env_clear()
        .envs(std::env::vars_os().filter(|(name, _)| name.to_str().is_some_and(needed)))
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    #[cfg(unix)]
    std::os::unix::process::CommandExt::process_group(&mut command, 0);
    command
}

/// Ends a program and what it started: `soffice` is a script, and the program it starts would go on without it.
fn end(child: &mut Child) {
    #[cfg(unix)]
    let ender = ["/bin/kill", "/usr/bin/kill"]
        .into_iter()
        .find(|program| Path::new(program).is_file())
        .map(|program| {
            let mut kill = Command::new(program);
            kill.args(["-s", "KILL", "--", &format!("-{}", child.id())]);
            kill
        });
    #[cfg(not(unix))]
    let ender = std::env::var_os("SystemRoot").map(|root| {
        let mut kill = Command::new(Path::new(&root).join("System32").join("taskkill.exe"));
        kill.args(["/T", "/F", "/PID", &child.id().to_string()]);
        kill
    });
    if let Some(mut ender) = ender {
        let _ = ender.stdout(Stdio::null()).stderr(Stdio::null()).status();
    }
    let _ = child.kill();
    let _ = child.wait();
}

/// Waits for a program to end, and ends it if it takes longer than `most`.
fn wait(mut child: Child, what: &Path, most: Duration) -> Result<(), String> {
    let started = Instant::now();
    let what = what.display();
    loop {
        match child.try_wait() {
            Ok(Some(status)) if status.success() => return Ok(()),
            Ok(Some(status)) => return Err(format!("{what} stopped with {status}")),
            Ok(None) if started.elapsed() > most => {
                end(&mut child);
                return Err(format!("{what} took more than {} seconds", most.as_secs()));
            }
            Ok(None) => std::thread::sleep(Duration::from_millis(100)),
            Err(e) => return Err(format!("{what}: {e}")),
        }
    }
}

/// A folder to draw in: one of a few kept for the purpose, closed to other users, and lent out one at a time. It is
/// reused so that it does not pile up (nothing here is ever deleted) and so that LibreOffice finds its profile
/// already made; it is private because LibreOffice reads its profile from it and writes into it, and a folder in
/// /tmp that anyone could plant would let them plant that profile or a link for the output to be written through.
fn workplace_in(bases: &[PathBuf]) -> Result<Slot, String> {
    profile::claim(&profile::WORKPLACES, bases, &[])
        .map_err(|e| format!("no private folder to draw the previews in: {e}"))
}

fn draw_pdf(office: &Path, dir: &Path, pptx: &[u8]) -> Result<PathBuf, String> {
    let input = dir.join("import.pptx");
    private::overwrite_own(&input, pptx)
        .map_err(|e| format!("cannot write {}: {e}", input.display()))?;
    // The PDF of an earlier import is in this folder still: it is emptied, so that a conversion that makes nothing
    // cannot be taken for one that made this file's.
    let pdf = dir.join("import.pdf");
    private::overwrite_own(&pdf, b"")
        .map_err(|e| format!("cannot write {}: {e}", pdf.display()))?;
    let child = command(office, dir)
        .env("SAL_USE_VCLPLUGIN", "svp")
        .arg(format!(
            "-env:UserInstallation=file://{}",
            dir.join("profile").display()
        ))
        .args(["--headless", "--convert-to", "pdf", "--outdir"])
        .arg(dir)
        .arg(&input)
        .spawn()
        .map_err(|e| format!("cannot start {}: {e}", office.display()))?;
    wait(child, office, WAIT)?;
    if fs::metadata(&pdf).is_ok_and(|m| m.is_file() && m.len() > 0) {
        Ok(pdf)
    } else {
        Err(format!("{} made no PDF", office.display()))
    }
}

fn draw_page(pdftoppm: &Path, pdf: &Path, dir: &Path, page: usize) -> Result<Vec<u8>, String> {
    let prefix = dir.join(format!("page-{page}"));
    let child = command(pdftoppm, dir)
        .args(["-png", "-singlefile", "-r"])
        .arg((96.0 * SCALE).to_string())
        .args(["-f", &page.to_string(), "-l", &page.to_string()])
        .arg(pdf)
        .arg(&prefix)
        .spawn()
        .map_err(|e| format!("cannot start {}: {e}", pdftoppm.display()))?;
    wait(child, pdftoppm, WAIT)?;
    let png = prefix.with_extension("png");
    fs::read(&png).map_err(|e| format!("cannot read {}: {e}", png.display()))
}

/// Gives each kept object of the deck a picture drawn from the file it came from. Returns the
/// pictures made, and how many objects got none.
pub fn add(deck: &mut Deck, pptx: &[u8]) -> Result<(Vec<MediaFile>, usize), String> {
    let mut targets = Vec::new();
    for (n, slide) in deck.slides.iter().enumerate() {
        // A hidden slide is not drawn to the PDF.
        if !slide.hidden {
            collect(&slide.elements, n, &mut targets);
        }
    }
    if targets.is_empty() {
        return Ok((Vec::new(), 0));
    }
    let office = ["soffice", "libreoffice"]
        .into_iter()
        .find_map(find_program)
        .ok_or("LibreOffice (soffice) was not found")?;
    let pdftoppm = find_program("pdftoppm");
    // Held until the pictures are cut, so that no one else works in the folder meanwhile.
    let place = workplace_in(&profile::bases(&profile::WORKPLACES, |name| {
        std::env::var_os(name)
    }))?;
    let dir = place.dir.clone();
    let pdf = draw_pdf(&office, &dir, pptx)?;

    // The page of a slide counts the slides before it that are drawn.
    let mut page_of = Vec::with_capacity(deck.slides.len());
    let mut drawn = 0;
    for slide in &deck.slides {
        if !slide.hidden {
            drawn += 1;
        }
        page_of.push(drawn);
    }
    let mut by_page: BTreeMap<usize, Vec<&Target>> = BTreeMap::new();
    for t in &targets {
        by_page.entry(page_of[t.slide]).or_default().push(t);
    }
    let (mut files, mut chosen, mut missed) = (Vec::new(), Vec::new(), 0);
    for (page, list) in by_page {
        let png = pdftoppm
            .as_deref()
            .and_then(|program| draw_page(program, &pdf, &dir, page).ok());
        let Some(png) = png else {
            missed += list.len();
            continue;
        };
        for t in list {
            match crop_preview(&png, t.rect, SCALE) {
                Some(file) => {
                    chosen.push((t.slide, t.id.clone(), file.path.clone()));
                    if !files.iter().any(|f: &MediaFile| f.path == file.path) {
                        files.push(file);
                    }
                }
                None => missed += 1,
            }
        }
    }
    for (slide, id, path) in chosen {
        if let Some(Element::Raw(r)) = deck.slides[slide].element_mut(&id) {
            r.preview = Some(path);
        }
    }
    Ok((files, missed))
}

#[cfg(test)]
mod tests;
