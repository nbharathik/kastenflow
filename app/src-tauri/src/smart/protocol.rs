//! The `smart` scheme: serves one smart page's folder, and the kit, to the
//! frame that shows the page, and nothing else.
//!
//! An address is `smart://localhost/<frame>/<page id>/<file>` (on Windows,
//! where a web view knows only http and https,
//! `http://smart.localhost/<frame>/<page id>/<file>`) or
//! `…/<frame>/kit/<version>/<file>`; the window's own frame loads
//! `…/<frame>/door/<page id>/<file>`, which shows the page inside it (`door`).
//! `<frame>` is a secret the window made for
//! one frame when it put the frame on screen (256 random bits, kept in the
//! `Runtime` until the frame goes away); it is in the path, so every relative
//! address in the page keeps it. A request whose secret is not a live frame's,
//! or not the frame of the page it names, is refused: a page's code, which
//! sees only its own address, can neither load another page's files nor send
//! its frame to another page. The path is cut at its slashes first and each
//! part is decoded and checked on its own, so an encoded slash, dot, colon or
//! backslash can never turn one part into two or into a way out. A part may
//! not be empty, hidden, `.` or `..`; a folder is never listed; the page must
//! be a smart page of the open vault; and its file is read through the core
//! (`smart_file`), which refuses links, odd names, other endings and large
//! files. Every answer says what it is (`nosniff`) and carries the policy
//! that keeps the page local: its own files, no network (and, when its owner
//! allowed it, pictures from the web).

use std::sync::Arc;

use kasten_core::Kasten;
use kasten_core::smart::{csp, is_allowed_path};
use tauri::Manager;
use tauri::http::{Method, Request, Response, StatusCode, header};

use super::code::Reading;
use super::runtime::{Busy, Runtime, is_nonce};
use super::{closing, door, kit, page};
use crate::commands::assets::percent_decode;

/// The script every page is given first, below the kit's folder.
const CLOSED: &str = "lib/closed.js";

/// The name of the scheme.
pub const SCHEME: &str = "smart";

/// A Studio's files: each one's path in the project folder and its bytes.
pub type StudioFiles = Vec<(String, Vec<u8>)>;

/// What the scheme needs to answer: the open vault, the page a live frame's
/// secret belongs to, and whether a page may show pictures from the web.
pub struct Serving<'a> {
    pub kasten: Option<&'a Kasten>,
    /// The id of the page whose frame has this secret, if a frame has it now.
    pub frame_page: &'a dyn Fn(&str) -> Option<String>,
    pub web_images: &'a dyn Fn(&str) -> bool,
    /// The code the frame with this secret is held to, when its page runs only because a person allowed
    /// it: such a frame is served from that reading and never from the vault.
    pub frame_code: &'a dyn Fn(&str) -> Option<Arc<Reading>>,
    /// The files of the Studio in a project folder, read once, when they are exactly the code a person
    /// allowed; none when not. A Studio's files are served from this reading and from no other.
    pub studio_code: &'a dyn Fn(&str) -> Option<StudioFiles>,
}

/// What is found for a request: the file's name, its bytes, and the page it
/// belongs to (the kit belongs to none).
struct Found {
    name: String,
    bytes: Vec<u8>,
    page_id: Option<String>,
}

/// The media type of a file, by its ending.
fn media_type(name: &str) -> &'static str {
    let ext = name
        .rsplit_once('.')
        .map(|(_, e)| e.to_ascii_lowercase())
        .unwrap_or_default();
    match ext.as_str() {
        "html" => "text/html; charset=utf-8",
        "js" => "text/javascript; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "json" => "application/json; charset=utf-8",
        "svg" => "image/svg+xml",
        "png" => "image/png",
        "jpg" => "image/jpeg",
        "webp" => "image/webp",
        "txt" | "yaml" => "text/plain; charset=utf-8",
        _ => "application/octet-stream",
    }
}

fn answer(status: StatusCode, kind: &str, policy: &str, body: Vec<u8>) -> Response<Vec<u8>> {
    Response::builder()
        .status(status)
        .header(header::CONTENT_TYPE, kind)
        .header(header::CONTENT_SECURITY_POLICY, policy)
        .header(header::X_CONTENT_TYPE_OPTIONS, "nosniff")
        .header(header::REFERRER_POLICY, "no-referrer")
        // A link or a `dns-prefetch` hint in the page makes the web view look a name up, which is a way to send a word out.
        .header(header::X_DNS_PREFETCH_CONTROL, "off")
        .header(header::CACHE_CONTROL, "no-cache")
        .body(body)
        .unwrap_or_else(|_| Response::new(Vec::new()))
}

/// A refusal in plain text, with the same safe headers as everything else.
fn plain(status: StatusCode, text: &str) -> Response<Vec<u8>> {
    answer(
        status,
        "text/plain; charset=utf-8",
        &csp(false),
        text.as_bytes().to_vec(),
    )
}

/// The address the frame's own page was reached at, `scheme://host`, when it
/// is one of the two this scheme is reached at.
fn base_of(request: &Request<Vec<u8>>) -> Option<String> {
    let uri = request.uri();
    let (scheme, host) = (uri.scheme_str()?, uri.host()?);
    let authority = uri.authority()?.as_str();
    let ours = matches!(
        (scheme, host),
        ("smart", "localhost") | ("http", "smart.localhost")
    );
    // No port, name or password: the host alone.
    (ours && authority == host).then(|| format!("{scheme}://{host}"))
}

/// The parts of a request's path, each decoded and checked.
fn parts_of(path: &str) -> Result<Vec<String>, StatusCode> {
    let rest = path.strip_prefix('/').ok_or(StatusCode::BAD_REQUEST)?;
    let mut parts = Vec::new();
    for raw in rest.split('/') {
        let part = percent_decode(raw).ok_or(StatusCode::BAD_REQUEST)?;
        if part.is_empty() {
            // A folder (a trailing slash), or `//`.
            return Err(StatusCode::NOT_FOUND);
        }
        if part.starts_with('.')
            || part.contains(['/', '\\', ':'])
            || part.chars().any(char::is_control)
        {
            return Err(StatusCode::BAD_REQUEST);
        }
        parts.push(part);
    }
    Ok(parts)
}

fn kit_file(parts: &[String]) -> Result<Found, StatusCode> {
    let (version, rel) = match parts {
        [_, version, rel @ ..] if !rel.is_empty() => (version, rel.join("/")),
        _ => return Err(StatusCode::NOT_FOUND),
    };
    let text = kit::file(version, &rel).ok_or(StatusCode::NOT_FOUND)?;
    Ok(Found {
        name: rel,
        bytes: text.as_bytes().to_vec(),
        page_id: None,
    })
}

/// A file of the page `owner`, the one the frame is for: the address must name
/// that page and no other. A frame held to the code a person allowed (`held`) is given that code: the
/// folder may have changed since, and is not looked at.
fn page_file(
    kasten: Option<&Kasten>,
    parts: &[String],
    owner: &str,
    held: Option<&Reading>,
) -> Result<Found, StatusCode> {
    let [id, rel @ ..] = parts else {
        return Err(StatusCode::NOT_FOUND);
    };
    if rel.is_empty() || !page::plausible_id(id) || id != owner {
        return Err(StatusCode::NOT_FOUND);
    }
    let rel = rel.join("/");
    if !is_allowed_path(&rel) {
        return Err(StatusCode::NOT_FOUND);
    }
    let kasten = kasten.ok_or(StatusCode::NOT_FOUND)?;
    let path = page::path_of(kasten, id).ok_or(StatusCode::NOT_FOUND)?;
    let from_vault = |rel: &str| kasten.smart_file(&path, rel).ok().map(|file| file.bytes);
    let bytes = match held {
        Some(code) => code.serve(&rel, from_vault),
        None => from_vault(&rel),
    };
    Ok(Found {
        name: rel,
        bytes: bytes.ok_or(StatusCode::NOT_FOUND)?,
        page_id: Some(id.clone()),
    })
}

/// A file of the Studio the frame is for: the address must name that Studio (`owner`) and a file of its
/// page or its mini apps. The bytes are the ones in `code`, the reading whose hash a person allowed,
/// not a second reading of the disk. Its data is never served; the page reaches it through the bridge.
fn studio_file(
    code: &[(String, Vec<u8>)],
    parts: &[String],
    owner: &str,
) -> Result<Found, StatusCode> {
    let [id, rel @ ..] = parts else {
        return Err(StatusCode::NOT_FOUND);
    };
    if rel.is_empty() || id != owner {
        return Err(StatusCode::NOT_FOUND);
    }
    let rel = rel.join("/");
    if kasten_core::studio::served_place(&rel).is_none() {
        return Err(StatusCode::NOT_FOUND);
    }
    let (_, bytes) = code
        .iter()
        .find(|(path, _)| *path == rel)
        .ok_or(StatusCode::NOT_FOUND)?;
    Ok(Found {
        name: rel,
        bytes: bytes.clone(),
        page_id: None,
    })
}

/// A page's own references to the kit, `smart://kit/1/kit.js`, name the kit
/// at the address the frame was reached at, with the frame's secret in it. A
/// page (an `.html` file) is also given the script that takes the peer
/// connection away, first of all (`closing`); the answer says it is UTF-8, so
/// bytes that are not are read as the web view would read them. What would
/// make the web view look a name up is taken out of it.
fn with_kit_at(name: &str, bytes: Vec<u8>, base: &str, frame: &str) -> Vec<u8> {
    let ext = name.rsplit_once('.').map(|(_, e)| e.to_ascii_lowercase());
    let kit_at = format!("{base}/{frame}/{}/", kit::SEGMENT);
    match ext.as_deref() {
        Some("html") => {
            let text = closing::shut(&String::from_utf8_lossy(&bytes));
            let text = text.replace("smart://kit/", &kit_at);
            let closed = format!("{kit_at}{}/{CLOSED}", kit::VERSION);
            closing::inject(&text, &closed).into_bytes()
        }
        Some("css") => match String::from_utf8(bytes) {
            Ok(text) => text.replace("smart://kit/", &kit_at).into_bytes(),
            Err(err) => err.into_bytes(),
        },
        _ => bytes,
    }
}

/// The id of the page whose frame has the secret `nonce`, asked for at each
/// request. With smart pages off for the page (its project's choice, else the
/// vault's plugin) nothing is served, whatever frames were left open: the
/// choice is read from the vault every time.
pub fn live_frame(
    kasten: Option<&Kasten>,
    runtime: Option<&Runtime>,
    nonce: &str,
) -> Option<String> {
    let id = runtime?.frame_page(nonce)?;
    // A code picture's frame belongs to no page of the vault, so no page's setting turns it off.
    if id == super::generator::ID {
        return Some(id);
    }
    // A Studio's frame is served while the project is still a Studio; smart pages being off changes nothing for it.
    if let Some(folder) = crate::studio::folder_of_owner(&id) {
        return kasten?.is_studio(folder).then_some(id);
    }
    let kasten = kasten?;
    let path = page::path_of(kasten, &id)?;
    kasten.smart_enabled_for_page(&path).then_some(id)
}

/// The scheme's handler for the app: answers on a thread of its own, from the
/// open vault (none is served while no vault is open) and the app's data
/// folder, where a person's leave for pictures from the web is kept.
pub fn handler<R: tauri::Runtime>(
    context: tauri::UriSchemeContext<'_, R>,
    request: Request<Vec<u8>>,
    responder: tauri::UriSchemeResponder,
) {
    // The presenter's window shows a deck's animations, and no smart page.
    let label = context.webview_label();
    if !crate::guard::serves(label, SCHEME)
        || (label == crate::presenter::PRESENTER
            && !super::guard::animation_path(request.uri().path()))
    {
        return responder.respond(plain(StatusCode::NOT_FOUND, "Not found"));
    }
    let app = context.app_handle().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let kasten = app
            .try_state::<crate::open_vault::OpenVault>()
            .and_then(|vault| vault.kasten());
        let dir = super::settings::dir_for(&app);
        let frame_code = |nonce: &str| app.try_state::<Runtime>()?.frame_code(nonce);
        // The code this request's frame is held to, if it is.
        let held = request
            .uri()
            .path()
            .split('/')
            .nth(1)
            .and_then(percent_decode)
            .and_then(|nonce| frame_code(&nonce));
        // The leave is for the files the person saw: it ends when they change. What counts is what the
        // frame is served.
        let web_images = |id: &str| {
            super::settings::web_images(dir.as_deref(), id, &|| {
                if let Some(code) = &held {
                    return code.leave.clone();
                }
                kasten
                    .as_deref()
                    .and_then(|k| page::path_of(k, id).map(|path| page::fingerprint(k, &path)))
                    .unwrap_or_default()
            })
        };
        let frame_page = |nonce: &str| {
            live_frame(
                kasten.as_deref(),
                app.try_state::<Runtime>().as_deref(),
                nonce,
            )
        };
        let studio_code =
            |folder: &str| crate::studio::approved_code(kasten.as_deref()?, dir.as_deref(), folder);
        // A frame has only so many requests open at once.
        let runtime = app.try_state::<Runtime>();
        let secret = request
            .uri()
            .path()
            .trim_start_matches('/')
            .split('/')
            .next()
            .unwrap_or_default();
        let admission = match runtime.as_deref().map(|rt| rt.admit(secret)) {
            // A page that keeps the app busy and then opens another of its files must not get that one without the script that closes it.
            Some(Err(Busy)) if request.uri().path().ends_with(CLOSED) => None,
            Some(Err(Busy)) => {
                responder.respond(plain(
                    StatusCode::SERVICE_UNAVAILABLE,
                    "Too many files at once; try again in a moment",
                ));
                return;
            }
            Some(Ok(guard)) => guard,
            None => None,
        };
        let response = respond(
            &Serving {
                kasten: kasten.as_deref(),
                frame_page: &frame_page,
                web_images: &web_images,
                frame_code: &frame_code,
                studio_code: &studio_code,
            },
            &request,
        );
        drop(admission);
        responder.respond(response);
    });
}

/// What the policy of a page says of its scripts.
const PAGE_SCRIPTS: &str = "script-src 'self' 'unsafe-inline'";

/// Whether the web view says it asks for something to show in a frame or a window, not in a page.
fn shown_as_a_page(request: &Request<Vec<u8>>) -> bool {
    request
        .headers()
        .get("sec-fetch-dest")
        .is_some_and(|dest| !matches!(dest.as_bytes(), b"image" | b"empty" | b"style"))
}

/// The answer to a request.
pub fn respond(serving: &Serving, request: &Request<Vec<u8>>) -> Response<Vec<u8>> {
    let head = *request.method() == Method::HEAD;
    if !head && *request.method() != Method::GET {
        return plain(
            StatusCode::METHOD_NOT_ALLOWED,
            "Only GET and HEAD are served",
        );
    }
    let Some(base) = base_of(request) else {
        return plain(StatusCode::NOT_FOUND, "Not found");
    };
    let parts = match parts_of(request.uri().path()) {
        Ok(parts) => parts,
        Err(status) => return plain(status, "Not found"),
    };
    // The first part is the frame's secret: a live frame's, or nothing is served.
    let [frame, rest @ ..] = parts.as_slice() else {
        return plain(StatusCode::NOT_FOUND, "Not found");
    };
    if !is_nonce(frame) {
        return plain(StatusCode::NOT_FOUND, "Not found");
    }
    // Asked before whether the frame is live: one that ends in between is refused, never taken for a
    // frame that is held to nothing.
    let held = (serving.frame_code)(frame);
    let Some(owner) = (serving.frame_page)(frame) else {
        return plain(StatusCode::NOT_FOUND, "Not found");
    };
    // A Studio's code is served only while it is the code a person allowed: a change an agent made
    // after they allowed it is not run, whatever the frame has open. It is read once here, and
    // what is served is that reading.
    let studio = match crate::studio::folder_of_owner(&owner) {
        Some(folder) => match (serving.studio_code)(folder) {
            Some(code) => Some(code),
            None => return plain(StatusCode::NOT_FOUND, "Not found"),
        },
        None => None,
    };
    if owner != super::generator::ID && rest.first().map(String::as_str) == Some(door::SEGMENT) {
        return match door::page(rest, &owner, &base, frame) {
            Some((page, policy)) => {
                let body = if head { Vec::new() } else { page.into_bytes() };
                answer(StatusCode::OK, media_type("door.html"), &policy, body)
            }
            None => plain(StatusCode::NOT_FOUND, "Not found"),
        };
    }
    let found = if owner == super::generator::ID {
        // A code picture's frame gets its runner and nothing else: no page, no kit.
        super::generator::file(rest)
            .map(|(name, bytes)| Found {
                name,
                bytes,
                page_id: None,
            })
            .ok_or(StatusCode::NOT_FOUND)
    } else if rest.first().map(String::as_str) == Some(kit::SEGMENT) {
        kit_file(rest)
    } else if let Some(code) = &studio {
        studio_file(code, rest, &owner)
    } else {
        page_file(serving.kasten, rest, &owner, held.as_deref())
    };
    let found = match found {
        Ok(found) => found,
        Err(status) => return plain(status, "Not found"),
    };
    let web = found
        .page_id
        .as_deref()
        .is_some_and(|id| (serving.web_images)(id));
    let kind = media_type(&found.name);
    // A picture can be a page too: shown as one, an SVG would run scripts that nothing was done to first.
    let is_svg = kind == "image/svg+xml";
    if is_svg && shown_as_a_page(request) {
        return plain(StatusCode::NOT_FOUND, "Not found");
    }
    let policy = if is_svg {
        csp(web).replace(PAGE_SCRIPTS, "script-src 'none'")
    } else {
        csp(web)
    };
    // The app's own runner pages are whole as they are: they close the peer connection themselves, and their frame is given no kit.
    let body = if owner == super::generator::ID {
        found.bytes
    } else {
        with_kit_at(&found.name, found.bytes, &base, frame)
    };
    let mut response = answer(
        StatusCode::OK,
        kind,
        &policy,
        if head { Vec::new() } else { body },
    );
    // A sandboxed frame asks with the origin "null": the answer may be read by
    // it (a module script), and by nobody else.
    let asked_by_a_frame = request
        .headers()
        .get(header::ORIGIN)
        .is_some_and(|v| v.as_bytes() == b"null");
    if asked_by_a_frame {
        response.headers_mut().insert(
            header::ACCESS_CONTROL_ALLOW_ORIGIN,
            header::HeaderValue::from_static("null"),
        );
    }
    response
}
