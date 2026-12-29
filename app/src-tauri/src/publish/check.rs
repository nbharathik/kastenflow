//! What may go out. The window made the files and the person saw them; this
//! looks at each once more, on its own, before anything is sent. A file that
//! is not exactly what a site of ours is made of stops the whole.

use std::collections::{BTreeMap, BTreeSet};

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD;
use kasten_core::publish::{ItemPage, PublishSource};
use sha2::{Digest, Sha256};

use super::contract::{PublishSend, SiteFile};
use super::html::{self, About};

/// The largest file that goes out.
pub const MOST_FILE: usize = 10 * 1024 * 1024;
/// The most one item takes in all.
pub const MOST_ALL: usize = 100 * 1024 * 1024;

/// A file ready to go out.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Ready {
    pub path: String,
    pub bytes: Vec<u8>,
}

/// The files of one item, and the files of the site its pages lead to.
#[derive(Debug, Default)]
pub struct Checked {
    pub files: Vec<Ready>,
    /// The page a link stands in, and the file it leads to.
    pub leads: Vec<(String, String)>,
}

/// One plain name: letters and digits of any script and dashes, as the
/// core makes them.
pub fn plain_name(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= 140
        && !name.starts_with('-')
        && name.chars().all(|c| c.is_alphanumeric() || c == '-')
}

/// A folder an item may have.
pub fn item_folder(name: &str) -> bool {
    plain_name(name) && !matches!(name.to_lowercase().as_str(), "look" | "files")
}

fn plain_file(name: &str) -> bool {
    name.rsplit_once('.').is_some_and(|(stem, ext)| {
        !stem.is_empty()
            && stem
                .split(['_', '.'])
                .all(|part| part.is_empty() || plain_name(part))
            && !stem.starts_with('.')
            && EXTENSIONS.contains(&ext)
    })
}

const EXTENSIONS: [&str; 10] = [
    "html", "css", "woff2", "png", "jpg", "jpeg", "gif", "webp", "avif", "txt",
];

/// A path of plain names from the site's root, ending in a file of a kind
/// the site has.
pub fn plain_path(path: &str) -> bool {
    match path.rsplit_once('/') {
        Some((folders, file)) => folders.split('/').all(plain_name) && plain_file(file),
        None => plain_file(path),
    }
}

/// Where a file of an item stands, if it may stand there at all.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Place {
    /// `index.html` and `404.html`
    Front,
    /// `look/…`
    Look,
    /// `<slug>/index.html` and `<slug>/<page>/index.html`
    Page,
    /// `<slug>/files/<hash>.<ext>`
    Picture,
}

fn place(path: &str, slug: &str) -> Option<Place> {
    if !plain_path(path) {
        return None;
    }
    let ext = path.rsplit('.').next().unwrap_or_default();
    match path.split('/').collect::<Vec<_>>()[..] {
        ["index.html" | "404.html"] => Some(Place::Front),
        ["look", _] => matches!(ext, "css" | "woff2" | "png" | "txt").then_some(Place::Look),
        [item, "index.html"] if item == slug => Some(Place::Page),
        [item, page, "index.html"] if item == slug && page != "files" => Some(Place::Page),
        [item, "files", file] if item == slug => {
            let hash = &file[..file.len() - ext.len() - 1];
            let hashed = (8..=64).contains(&hash.len())
                && hash
                    .bytes()
                    .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit());
            let picture = matches!(ext, "png" | "jpg" | "jpeg" | "gif" | "webp" | "avif");
            (hashed && picture).then_some(Place::Picture)
        }
        _ => None,
    }
}

/// Refuses what the vault could not remember: a page must never be on the web
/// with nothing here to say so. The record in kasten-core holds the same rules;
/// they are asked here before anything is sent.
pub fn can_be_recorded(send: &PublishSend) -> Result<(), String> {
    let wrong = |what: &str| Err(format!("“{}” cannot go out: {what}", send.title));
    if !item_folder(&send.slug) {
        return wrong("its address is not a plain name");
    }
    let Some((first, rest)) = send.pages.split_first() else {
        return wrong("it has no pages");
    };
    if !first.slug.is_empty() {
        return wrong("it has no first page");
    }
    let mut seen = BTreeSet::new();
    if rest
        .iter()
        .any(|page| !item_folder(&page.slug) || !seen.insert(page.slug.to_lowercase()))
    {
        return wrong("the address of one of its pages is not a plain name, or is there twice");
    }
    Ok(())
}

/// Holds what the person agreed to against the vault as it is now: the same
/// pages, unchanged since. A page locked, changed or taken out since the
/// preview does not go out.
pub fn same_as_vault(send: &PublishSend, now: &PublishSource) -> Result<(), String> {
    const AGAIN: &str = "Look at the preview again before it goes out";
    if !item_folder(&send.slug) || send.slug != now.slug {
        return Err(format!(
            "The address of the page is another one now. {AGAIN}"
        ));
    }
    if send.title != now.title || now.pages.is_empty() {
        return Err(format!(
            "“{}” has changed since the preview. {AGAIN}",
            send.title
        ));
    }
    let by_path: BTreeMap<&str, &ItemPage> =
        send.pages.iter().map(|p| (p.path.as_str(), p)).collect();
    for page in &now.pages {
        let same = by_path.get(page.path.as_str()).is_some_and(|sent| {
            sent.id == page.id
                && sent.title == page.title
                && sent.slug == page.slug
                && sent.mark == page.mark
        });
        if !same {
            return Err(format!(
                "“{}” has changed since the preview. {AGAIN}",
                page.title
            ));
        }
    }
    if send.pages.len() != now.pages.len() || by_path.len() != now.pages.len() {
        return Err(format!(
            "The pages are not the same as in the preview. {AGAIN}"
        ));
    }
    Ok(())
}

/// Checks every file and makes it ready. `read` reads a picture of the vault.
pub fn check(
    send: &PublishSend,
    site: &str,
    read: &dyn Fn(&str) -> Result<Vec<u8>, String>,
) -> Result<Checked, String> {
    if !item_folder(&send.slug) {
        return Err(format!("“{}” cannot be a folder of the site", send.slug));
    }
    let mut out = Checked::default();
    let mut seen = BTreeSet::new();
    let mut pages = BTreeSet::new();
    let mut all = 0usize;
    for file in &send.files {
        let path = file.path.as_str();
        let at = place(path, &send.slug)
            .ok_or_else(|| format!("“{path}” cannot be a file of the site"))?;
        // Two names that differ in case only are one file on some computers.
        if !seen.insert(path.to_lowercase()) {
            return Err(format!("“{path}” is there twice"));
        }
        let ready = match at {
            Place::Page | Place::Front => {
                let text = only_text(file)?;
                let about = About {
                    path,
                    site,
                    // The site's own front names nothing, so it need not say so.
                    listed: send.listed || at == Place::Front,
                };
                let leads = html::check(text, &about)
                    .map_err(|why| format!("The page “{path}” cannot go out: {why}"))?;
                out.leads
                    .extend(leads.into_iter().map(|to| (path.to_owned(), to)));
                if at == Place::Page {
                    pages.insert(path.to_owned());
                }
                text.as_bytes().to_vec()
            }
            Place::Look => look(file)?,
            Place::Picture => picture(file, read)?,
        };
        if ready.len() > MOST_FILE {
            return Err(format!("{} is larger than 10 MB", name_of(file)));
        }
        all += ready.len();
        if all > MOST_ALL {
            return Err("The pages and pictures are more than 100 MB together".into());
        }
        out.files.push(Ready {
            path: path.to_owned(),
            bytes: ready,
        });
    }
    let agreed: BTreeSet<String> = send
        .pages
        .iter()
        .map(|p| match p.slug.as_str() {
            "" => format!("{}/index.html", send.slug),
            page => format!("{}/{page}/index.html", send.slug),
        })
        .collect();
    let shown: BTreeSet<&str> = out.leads.iter().map(|(_, to)| to.as_str()).collect();
    let unseen = send.files.iter().find(|f| {
        place(&f.path, &send.slug) == Some(Place::Picture) && !shown.contains(f.path.as_str())
    });
    if let Some(file) = unseen {
        return Err(format!(
            "The picture {} is on none of the pages",
            name_of(file)
        ));
    }
    if agreed != pages || agreed.len() != send.pages.len() {
        return Err("The files are not the pages of the preview".into());
    }
    Ok(out)
}

/// The names of the item's own pictures, which say what is in them.
pub fn pictures(send: &PublishSend) -> Vec<String> {
    let folder = format!("{}/files/", send.slug);
    let names = send
        .files
        .iter()
        .filter_map(|f| f.path.strip_prefix(&folder));
    names
        .map(str::to_owned)
        .collect::<BTreeSet<_>>()
        .into_iter()
        .collect()
}

/// What to call a file when it is refused: a picture by its name in the vault.
fn name_of(file: &SiteFile) -> String {
    format!("“{}”", file.asset.as_deref().unwrap_or(&file.path))
}

fn only_text(file: &SiteFile) -> Result<&str, String> {
    match (&file.text, &file.asset, &file.base64) {
        (Some(text), None, None) => Ok(text),
        _ => Err(format!("“{}” is not text", file.path)),
    }
}

fn bytes_of(
    file: &SiteFile,
    read: &dyn Fn(&str) -> Result<Vec<u8>, String>,
) -> Result<Vec<u8>, String> {
    match (&file.text, &file.asset, &file.base64) {
        (None, Some(asset), None) => read(asset),
        (None, None, Some(text)) => STANDARD
            .decode(text)
            .map_err(|_| format!("“{}” did not arrive whole", file.path)),
        _ => Err(format!("“{}” is not a file", file.path)),
    }
}

/// The name of a picture with these bytes, as the window gives it: the first
/// eight bytes of the SHA-256.
pub fn picture_name(bytes: &[u8]) -> String {
    let digest = Sha256::digest(bytes);
    digest[..8].iter().map(|b| format!("{b:02x}")).collect()
}

fn picture(
    file: &SiteFile,
    read: &dyn Fn(&str) -> Result<Vec<u8>, String>,
) -> Result<Vec<u8>, String> {
    let bytes = bytes_of(file, read)?;
    // One of the vault is read only now, and its name says what was seen.
    if file.asset.is_some() && !file.path.contains(&format!("/{}.", picture_name(&bytes))) {
        return Err(format!(
            "The picture {} has changed since the preview. Look at the preview again before it goes out",
            name_of(file)
        ));
    }
    let (kind, bytes) = slides_core::photo::clean(&bytes)
        .map_err(|why| format!("The picture {} cannot go out: {why}", name_of(file)))?;
    let ext = file.path.rsplit('.').next().unwrap_or_default();
    if !kind.fits(ext) {
        return Err(format!(
            "The picture {} is not what its name says",
            name_of(file)
        ));
    }
    Ok(bytes)
}

/// The style sheet, the fonts and their licence, a small picture.
fn look(file: &SiteFile) -> Result<Vec<u8>, String> {
    let nothing = |_: &str| Err("The look of the site has no files of the vault".to_owned());
    match file.path.rsplit('.').next() {
        Some("css") => {
            let text = only_text(file)?;
            css(text).map_err(|why| format!("“{}” cannot go out: {why}", file.path))?;
            Ok(text.as_bytes().to_vec())
        }
        Some("txt") => Ok(only_text(file)?.as_bytes().to_vec()),
        Some("woff2") => {
            let bytes = bytes_of(file, &nothing)?;
            if !bytes.starts_with(b"wOF2") {
                return Err(format!("“{}” is not a font", file.path));
            }
            Ok(bytes)
        }
        _ => picture(file, &nothing),
    }
}

/// Refuses a style sheet that loads anything from outside `look/`. It is
/// read as plain text with its escapes undone, comments and all: a word that
/// must not be there is refused wherever it stands.
fn css(text: &str) -> Result<(), String> {
    let plain = unescaped(text).to_lowercase();
    for word in [
        "@import",
        "image-set(",
        "expression(",
        "javascript:",
        "-moz-binding",
        "<",
    ] {
        if plain.contains(word) {
            return Err(format!("it holds “{word}”"));
        }
    }
    let mut rest = plain.as_str();
    while let Some(at) = rest.find("url(") {
        rest = &rest[at + 4..];
        let end = rest.find(')').ok_or("it is cut off")?;
        let target = rest[..end].trim();
        let bare = target
            .strip_prefix('"')
            .and_then(|t| t.strip_suffix('"'))
            .or_else(|| target.strip_prefix('\'').and_then(|t| t.strip_suffix('\'')))
            .unwrap_or(target);
        let bare = bare.strip_prefix("./").unwrap_or(bare);
        if bare.contains('/') || !plain_file(bare) {
            return Err(format!("it loads “{bare}”"));
        }
        rest = &rest[end..];
    }
    Ok(())
}

/// A style sheet with its escapes (`\69 mport`) read.
fn unescaped(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut chars = text.chars().peekable();
    while let Some(c) = chars.next() {
        if c != '\\' {
            out.push(c);
            continue;
        }
        let mut hex = String::new();
        while hex.len() < 6
            && let Some(digit) = chars.next_if(char::is_ascii_hexdigit)
        {
            hex.push(digit);
        }
        if hex.is_empty() {
            // The next character stands for itself; a line's end for nothing.
            out.extend(chars.next().filter(|c| *c != '\n'));
        } else {
            chars.next_if(|c| c.is_ascii_whitespace());
            let code = u32::from_str_radix(&hex, 16).ok();
            out.push(code.and_then(char::from_u32).unwrap_or('\u{fffd}'));
        }
    }
    out
}
