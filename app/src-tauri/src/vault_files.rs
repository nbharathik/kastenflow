//! The `asset` scheme: the open vault's own files (a picture in a page, a film
//! on a slide) for the two windows that show them, and nobody else.
//!
//! Tauri can answer this scheme by itself, but it does so for every web view
//! of the app, the browser tab's and the deck preview's among them, and tells
//! each that the site it was opened at may read what comes back. A page of the
//! open web that guessed where a vault is kept could then read its notes. So
//! the app answers the scheme: only the main window and the presenter's get a
//! file, and only a page of the app's own may read one.
//!
//! What there is to show is the scope `show_files` sets (the vault without
//! `.git`, `.kasten` and `.trash`, links followed before the check). A path is
//! first held to the vault's folder by its spelling alone, in each way the
//! folder may be written (`OpenVault::folders`): an address made up by a page
//! inside a frame never makes the app look anywhere else, least of all at a
//! folder another computer shares.
//!
//! A file is never a page. Opened as one, it is in a sandbox where nothing
//! runs and nothing is loaded.

use std::fs::{self, File};
use std::io::{self, ErrorKind, Read, Seek, SeekFrom};
use std::path::{Component, Path, PathBuf};

use tauri::http::response::Builder;
use tauri::http::{Method, Request, Response, StatusCode, header};
use tauri::utils::mime_type::MimeType;
use tauri::{Manager, Runtime, UriSchemeContext, UriSchemeResponder};

use crate::commands::assets::percent_decode;
use crate::guard::{own_origin, serves};
use crate::open_vault::OpenVault;

/// The name of the scheme. In an address it is `asset://localhost/`, and on
/// Windows, where a web view only knows http and https, `http://asset.localhost/`.
pub const SCHEME: &str = "asset";

/// What a file opened as a page may do: look as it was drawn, and nothing more.
const POLICY: &str =
    "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; sandbox";

/// The most bytes in one answer to a range, so that a long film comes in parts.
const MOST: u64 = 1000 * 1024;

/// How much of a file is looked at to tell what it is.
const LOOK: u64 = 8192;

/// The files there are to show: those of the open vault, and of them the ones the scope allows.
pub struct Shown<'a> {
    /// The vault's folder, in each way it may be written; none while no vault is open.
    pub folders: &'a [PathBuf],
    pub allowed: &'a dyn Fn(&Path) -> bool,
}

/// Answers a request off the main thread: a long film must not hold the window up.
pub fn handler<R: Runtime>(
    context: UriSchemeContext<'_, R>,
    request: Request<Vec<u8>>,
    responder: UriSchemeResponder,
) {
    let app = context.app_handle().clone();
    let label = context.webview_label().to_owned();
    tauri::async_runtime::spawn_blocking(move || {
        let folders = app
            .try_state::<OpenVault>()
            .map(|vault| vault.folders())
            .unwrap_or_default();
        let scope = app.asset_protocol_scope();
        let shown = Shown {
            folders: &folders,
            allowed: &|path| scope.is_allowed(path),
        };
        responder.respond(respond(&label, &shown, &request));
    });
}

/// The answer to a request from the web view named `label`.
pub fn respond(label: &str, shown: &Shown, request: &Request<Vec<u8>>) -> Response<Vec<u8>> {
    let text = |name| request.headers().get(name).and_then(|v| v.to_str().ok());
    let reader = reader(text(header::ORIGIN));
    let refused = |status| finished(answer(status, reader), Vec::new());
    if !serves(label, SCHEME) {
        return refused(StatusCode::FORBIDDEN);
    }
    let head = *request.method() == Method::HEAD;
    if !head && *request.method() != Method::GET {
        return refused(StatusCode::METHOD_NOT_ALLOWED);
    }
    let Some(path) = named(request.uri().path()) else {
        return refused(StatusCode::BAD_REQUEST);
    };
    let ours = shown.folders.iter().any(|folder| path.starts_with(folder));
    if !ours || !(shown.allowed)(&path) {
        return refused(StatusCode::FORBIDDEN);
    }
    read(&path, head, text(header::RANGE), reader).unwrap_or_else(|err| {
        refused(match err.kind() {
            ErrorKind::NotFound => StatusCode::NOT_FOUND,
            ErrorKind::PermissionDenied => StatusCode::FORBIDDEN,
            _ => StatusCode::INTERNAL_SERVER_ERROR,
        })
    })
}

/// The one origin that may read an answer: the app's own page, as the request
/// names it, else as this system serves it.
fn reader(origin: Option<&str>) -> &str {
    let ours = if cfg!(windows) {
        "http://tauri.localhost"
    } else {
        "tauri://localhost"
    };
    origin.filter(|o| own_origin(o)).unwrap_or(ours)
}

/// What every answer says: who may read it, and that it is no page.
fn answer(status: StatusCode, reader: &str) -> Builder {
    Response::builder()
        .status(status)
        .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, reader)
        .header(header::CONTENT_SECURITY_POLICY, POLICY)
        .header(header::X_CONTENT_TYPE_OPTIONS, "nosniff")
}

fn finished(answer: Builder, body: Vec<u8>) -> Response<Vec<u8>> {
    answer
        .body(body)
        .unwrap_or_else(|_| Response::new(Vec::new()))
}

/// The file a request names: a whole path, with no way up in it.
fn named(request_path: &str) -> Option<PathBuf> {
    let path = PathBuf::from(percent_decode(request_path.strip_prefix('/')?)?);
    let plain = path.is_absolute() && path.components().all(|c| c != Component::ParentDir);
    plain.then_some(path)
}

/// The file at `path`, or the part of it `range` asks for.
fn read(
    path: &Path,
    head: bool,
    range: Option<&str>,
    reader: &str,
) -> io::Result<Response<Vec<u8>>> {
    // A folder is not listed, and what is no file at all might never end.
    if !fs::metadata(path)?.is_file() {
        return Err(ErrorKind::NotFound.into());
    }
    let mut file = File::open(path)?;
    let len = file.metadata()?.len();
    let mut start = Vec::new();
    file.by_ref().take(LOOK).read_to_end(&mut start)?;
    let name = path.to_string_lossy().to_lowercase();
    let kind = MimeType::parse_with_fallback(&start, &name, MimeType::OctetStream);
    let (status, from, size) = match part(range, len) {
        Part::Whole => (StatusCode::OK, 0, len),
        Part::Bytes(from, to) => (StatusCode::PARTIAL_CONTENT, from, to + 1 - from),
        Part::Missing => {
            let none = answer(StatusCode::RANGE_NOT_SATISFIABLE, reader)
                .header(header::CONTENT_RANGE, format!("bytes */{len}"));
            return Ok(finished(none, Vec::new()));
        }
    };
    let mut out = answer(status, reader)
        .header(header::CONTENT_TYPE, kind)
        .header(header::CONTENT_LENGTH, size)
        .header(header::ACCEPT_RANGES, "bytes");
    if status == StatusCode::PARTIAL_CONTENT {
        let to = from + size - 1;
        out = out
            .header(header::CONTENT_RANGE, format!("bytes {from}-{to}/{len}"))
            .header(header::ACCESS_CONTROL_EXPOSE_HEADERS, "content-range");
    }
    let mut body = Vec::new();
    if !head {
        file.seek(SeekFrom::Start(from))?;
        file.take(size).read_to_end(&mut body)?;
    }
    Ok(finished(out, body))
}

/// What a request wants of a file: all of it, or the bytes from one place to
/// another (both included), if there are any.
#[derive(Debug, PartialEq, Eq)]
enum Part {
    Whole,
    Bytes(u64, u64),
    Missing,
}

/// Reads a `Range` header for a file of `len` bytes. A header that is not one
/// single range of bytes is passed over, as HTTP allows: the whole file is the
/// answer then.
fn part(range: Option<&str>, len: u64) -> Part {
    let asked = range
        .and_then(|r| r.trim().strip_prefix("bytes="))
        .filter(|r| !r.contains(','))
        .and_then(|r| r.split_once('-'));
    let Some((from, to)) = asked else {
        return Part::Whole;
    };
    let last = len.saturating_sub(1);
    let (start, end) = match (from.trim().parse::<u64>(), to.trim().parse::<u64>()) {
        (Ok(start), Ok(end)) => (start, end.min(last)),
        (Ok(start), Err(_)) if to.trim().is_empty() => (start, last),
        // The last so many bytes.
        (Err(_), Ok(count)) if from.trim().is_empty() && count > 0 => {
            (len.saturating_sub(count), last)
        }
        _ => return Part::Whole,
    };
    if len == 0 || start > end {
        return Part::Missing;
    }
    Part::Bytes(start, end.min(start + MOST - 1))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A vault of one test, gone when the test is over.
    struct Vault(PathBuf);

    impl Vault {
        fn new(name: &str) -> Vault {
            let dir = std::env::temp_dir()
                .join(format!("kasten-vault-files-{name}-{}", std::process::id()));
            fs::create_dir_all(dir.join("journal")).unwrap();
            fs::write(dir.join("journal/2026-12-24.md"), "# Private\n").unwrap();
            fs::write(dir.join("map.svg"), "<svg/>").unwrap();
            Vault(dir)
        }

        /// What the web view `label` gets for `path`, with `headers` on the request.
        fn ask(&self, label: &str, path: &Path, headers: &[(&str, &str)]) -> Response<Vec<u8>> {
            let mut encoded = String::new();
            for byte in path.to_str().unwrap().bytes() {
                encoded.push_str(&format!("%{byte:02X}"));
            }
            let mut request = Request::builder().uri(format!("asset://localhost/{encoded}"));
            for (name, value) in headers {
                request = request.header(*name, *value);
            }
            let shown = Shown {
                folders: std::slice::from_ref(&self.0),
                allowed: &|path| !path.starts_with(self.0.join(".kasten")),
            };
            respond(label, &shown, &request.body(Vec::new()).unwrap())
        }
    }

    impl Drop for Vault {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    fn told<'a>(response: &'a Response<Vec<u8>>, name: &str) -> &'a str {
        response.headers()[name].to_str().unwrap()
    }

    #[test]
    fn the_windows_that_show_files_get_them_and_a_page_of_the_web_gets_none() {
        let vault = Vault::new("windows");
        let note = vault.0.join("journal/2026-12-24.md");
        for label in ["main", "presenter"] {
            let answer = vault.ask(label, &note, &[]);
            assert_eq!(answer.status(), StatusCode::OK, "{label}");
            assert_eq!(answer.body(), b"# Private\n", "{label}");
        }
        for label in ["web-t1abc", "web-preview", "capture", "identify-0", ""] {
            for origin in ["https://example.com", "tauri://localhost", "null"] {
                let answer = vault.ask(label, &note, &[("origin", origin)]);
                assert_eq!(answer.status(), StatusCode::FORBIDDEN, "{label} {origin}");
                assert!(answer.body().is_empty(), "{label} {origin}");
            }
        }
    }

    #[test]
    fn only_a_page_of_the_app_s_own_may_read_an_answer() {
        let vault = Vault::new("readers");
        let picture = vault.0.join("map.svg");
        // A page shown in a frame of the main window asks under the window's name.
        let ours = reader(None).to_owned();
        for headers in [&[][..], &[("origin", "https://example.com")][..]] {
            let answer = vault.ask("main", &picture, headers);
            assert_eq!(told(&answer, "access-control-allow-origin"), ours);
            assert_eq!(told(&answer, "content-type"), "image/svg+xml");
        }
        // And a file opened as a page runs nothing, whatever is in it.
        let answer = vault.ask("main", &picture, &[]);
        assert!(told(&answer, "content-security-policy").ends_with("; sandbox"));
        let note = vault.ask("main", &vault.0.join("journal/2026-12-24.md"), &[]);
        assert_eq!(told(&note, "content-type"), "application/octet-stream");
        assert_eq!(told(&note, "x-content-type-options"), "nosniff");
    }

    #[test]
    fn a_path_outside_the_vault_is_not_even_looked_at() {
        let vault = Vault::new("outside");
        let shown = Shown {
            folders: std::slice::from_ref(&vault.0),
            allowed: &|path| panic!("{} was looked at", path.display()),
        };
        for path in [
            "/%2Fetc%2Fpasswd",
            // A folder another computer shares, as Windows and as others write it.
            "/%5C%5Cexample.com%5Cshare%5Ca.png",
            "/%2F%2Fexample.com%2Fshare%2Fa.png",
            "/notes%2Fa.md",
            "/",
        ] {
            let request = Request::builder().uri(format!("asset://localhost{path}"));
            let answer = respond("main", &shown, &request.body(Vec::new()).unwrap());
            assert!(answer.status().is_client_error(), "{path}");
        }
        let up = vault.0.join("journal/../../somewhere-else.md");
        let answer = vault.ask("main", &up, &[]);
        assert_eq!(answer.status(), StatusCode::BAD_REQUEST);
        // What the scope keeps out stays out, and what is not there is not found.
        let private = vault.ask("main", &vault.0.join(".kasten/config.json"), &[]);
        assert_eq!(private.status(), StatusCode::FORBIDDEN);
        for gone in ["gone.png", "journal"] {
            let answer = vault.ask("main", &vault.0.join(gone), &[]);
            assert_eq!(answer.status(), StatusCode::NOT_FOUND, "{gone}");
        }
    }

    #[test]
    fn a_film_comes_in_the_parts_that_are_asked_for() {
        let vault = Vault::new("parts");
        let film = vault.0.join("film.bin");
        let bytes: Vec<u8> = (0..MOST + 10).map(|n| (n % 251) as u8).collect();
        fs::write(&film, &bytes).unwrap();
        let len = bytes.len();
        let first = vault.ask("presenter", &film, &[("range", "bytes=0-")]);
        assert_eq!(first.status(), StatusCode::PARTIAL_CONTENT);
        assert_eq!(first.body().len() as u64, MOST);
        assert_eq!(
            told(&first, "content-range"),
            format!("bytes 0-{}/{len}", MOST - 1)
        );
        let middle = vault.ask("main", &film, &[("range", "bytes=10-19")]);
        assert_eq!(middle.body(), &bytes[10..20]);
        let end = vault.ask("main", &film, &[("range", "bytes=-5")]);
        assert_eq!(end.body(), &bytes[len - 5..]);
        let past = vault.ask("main", &film, &[("range", &format!("bytes={len}-"))]);
        assert_eq!(past.status(), StatusCode::RANGE_NOT_SATISFIABLE);
        let whole = vault.ask("main", &film, &[]);
        assert_eq!((whole.status(), whole.body()), (StatusCode::OK, &bytes));
    }

    #[test]
    fn a_range_is_read_as_http_says() {
        assert_eq!(part(Some("bytes=3-5"), 10), Part::Bytes(3, 5));
        assert_eq!(part(Some("bytes=3-500"), 10), Part::Bytes(3, 9));
        assert_eq!(part(Some("bytes=-50"), 10), Part::Bytes(0, 9));
        assert_eq!(part(Some("bytes=0-"), 0), Part::Missing);
        assert_eq!(part(Some("bytes=5-3"), 10), Part::Missing);
        for whole in [
            None,
            Some("bytes=0-1,3-4"),
            Some("items=0-1"),
            Some("bytes=a-b"),
        ] {
            assert_eq!(part(whole, 10), Part::Whole, "{whole:?}");
        }
    }
}
