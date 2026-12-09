//! `studio` with `kind: lint`: a text check of a Studio's files that says what to fix. It reads the
//! files and does not run the page. It is not a parser: it can miss a script error or an address built
//! from pieces, and the app's sandbox, not this check, keeps a page offline and inside its manifest.

use kasten_core::studio::{INDEX_FILE, MANIFEST_FILE, StudioManifest, served_place};
use kasten_core::{Kasten, Result};
use serde_json::{Value, json};

/// A Studio bigger than this is slow to open: a warning.
const HEAVY: u64 = 1024 * 1024;

fn finding(severity: &str, file: &str, line: Option<usize>, message: impl Into<String>) -> Value {
    let mut out = json!({ "severity": severity, "file": file, "message": message.into() });
    if let Some(line) = line {
        out["line"] = json!(line);
    }
    out
}

/// The 1-based line of byte `at` in `text`.
fn line_of(text: &str, at: usize) -> usize {
    text[..at.min(text.len())].matches('\n').count() + 1
}

/// Each place `needle` is found in `text`, as a line number.
fn lines_with(text: &str, needle: &str) -> Vec<usize> {
    text.match_indices(needle)
        .map(|(at, _)| line_of(text, at))
        .collect()
}

/// The values of `attr="…"` in `html`, with the line each is on.
fn attribute_values<'a>(html: &'a str, attr: &str) -> Vec<(&'a str, usize)> {
    let mut out = Vec::new();
    let pattern = format!("{attr}=\"");
    for (at, _) in html.match_indices(&pattern) {
        let start = at + pattern.len();
        if let Some(len) = html[start..].find('"') {
            out.push((&html[start..start + len], line_of(html, at)));
        }
    }
    out
}

/// The calls of the sandbox's own network, storage and other doors a page cannot use.
const NETWORK: [&str; 6] = [
    "fetch(",
    "XMLHttpRequest",
    "WebSocket",
    "EventSource",
    "sendBeacon",
    "importScripts",
];
const STORAGE: [&str; 4] = [
    "localStorage",
    "sessionStorage",
    "indexedDB",
    "document.cookie",
];
/// Bridge calls this version refuses.
const REFUSED: [&str; 6] = [
    "kasten.update(",
    "kasten.addTags(",
    "kasten.append(",
    "kasten.toggle",
    "kasten.journal(",
    "kasten.board(",
];

fn code_file(name: &str, text: &str, manifest: Option<&StudioManifest>, out: &mut Vec<Value>) {
    let is_html = name.ends_with(".html");
    let is_js = name.ends_with(".js") || is_html;
    // Web addresses: the page has no network, so a link out or a script from a CDN never loads.
    for scheme in ["http://", "https://"] {
        for line in lines_with(text, scheme) {
            let namespace = text
                .lines()
                .nth(line - 1)
                .is_some_and(|l| l.contains("www.w3.org"));
            if !namespace {
                out.push(finding(
                    "warning",
                    name,
                    Some(line),
                    "A web address: a Studio has no network, so nothing is loaded from it. Put what it needs in the Studio's own files",
                ));
            }
        }
    }
    if is_js {
        for needle in NETWORK {
            for line in lines_with(text, needle) {
                out.push(finding(
                    "error",
                    name,
                    Some(line),
                    format!("`{needle}` needs the network, which the sandbox does not give. Read notes with kasten.list, kasten.query or kasten.read"),
                ));
            }
        }
        for needle in STORAGE {
            for line in lines_with(text, needle) {
                out.push(finding(
                    "warning",
                    name,
                    Some(line),
                    format!("`{needle}` is not kept for a Studio's page (it has no origin of its own). Keep data with kasten.data.set and kasten.data.get"),
                ));
            }
        }
        for needle in REFUSED {
            for line in lines_with(text, needle) {
                out.push(finding(
                    "error",
                    name,
                    Some(line),
                    format!("`{needle}…` is refused in this version of the bridge: a Studio reads the notes its manifest lists, keeps its own data and makes notes where createNotesIn says"),
                ));
            }
        }
        if let Some(manifest) = manifest {
            if !manifest.data {
                for line in lines_with(text, "kasten.data.") {
                    out.push(finding(
                        "error",
                        name,
                        Some(line),
                        "kasten.data needs \"data\": true in the manifest",
                    ));
                }
            }
            if manifest.create_notes_in.is_empty() {
                for line in lines_with(text, "kasten.createNote(") {
                    out.push(finding(
                        "error",
                        name,
                        Some(line),
                        "kasten.createNote needs a place in createNotesIn in the manifest",
                    ));
                }
            }
            if manifest.reads.is_empty() {
                for call in [
                    "kasten.list(",
                    "kasten.query(",
                    "kasten.read(",
                    "kasten.search(",
                    "kasten.tasks(",
                ] {
                    for line in lines_with(text, call) {
                        out.push(finding(
                            "warning",
                            name,
                            Some(line),
                            format!("`{call}…` sees no notes: the manifest's reads is empty"),
                        ));
                    }
                }
            }
        }
    }
    if text.contains("smart://kit/") && !text.contains("smart://kit/1/") {
        out.push(finding(
            "error",
            name,
            None,
            "This app has kit version 1 only (smart://kit/1/)",
        ));
    }
}

fn page_basics(name: &str, html: &str, out: &mut Vec<Value>) {
    if !html.contains("<html") || !html.contains("lang=") {
        out.push(finding(
            "warning",
            name,
            None,
            "Say the page's language: <html lang=\"en\">",
        ));
    }
    if !html.contains("<title") {
        out.push(finding(
            "info",
            name,
            None,
            "A <title> names the page for screen readers",
        ));
    }
    if !html.contains("viewport") {
        out.push(finding("info", name, None, "Add <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\"> so the page fits a narrow window"));
    }
    for (at, _) in html.match_indices("<img") {
        let tag_end = html[at..].find('>').map_or(html.len(), |n| at + n);
        if !html[at..tag_end].contains("alt=") {
            out.push(finding(
                "warning",
                name,
                Some(line_of(html, at)),
                "An <img> needs an alt text (alt=\"\" if it only decorates)",
            ));
        }
    }
}

/// The findings for the Studio in `folder`: errors first, then warnings, then notes.
pub(super) fn lint(k: &Kasten, folder: &str) -> Result<Vec<Value>> {
    let listing = k.studio_listing(folder)?;
    let mut out: Vec<Value> = listing
        .problems
        .iter()
        .map(|p| finding("error", "", None, p.clone()))
        .collect();
    let manifest = listing.manifest.as_ref();
    if manifest.is_none() && !listing.problems.iter().any(|p| p.contains(MANIFEST_FILE)) {
        out.push(finding(
            "error",
            MANIFEST_FILE,
            None,
            "The manifest does not read",
        ));
    }
    if listing.total_bytes > HEAVY {
        out.push(finding(
            "warning",
            "",
            None,
            "The Studio is over 1 MB, so it is slow to open. Keep what it needs",
        ));
    }
    for file in &listing.files {
        if served_place(&file.path).is_none() {
            continue;
        }
        let Ok(bytes) = k.studio_file(folder, &file.path) else {
            continue;
        };
        let Some(text) = bytes.text() else { continue };
        let local = &file.path;
        if local.ends_with(".html") || local.ends_with(".js") || local.ends_with(".css") {
            code_file(local, text, manifest, &mut out);
        }
        if local.ends_with(".html") {
            if local == INDEX_FILE {
                page_basics(local, text, &mut out);
            }
            // Files the page loads that are not there.
            let dir = local.rsplit_once('/').map_or("", |(dir, _)| dir);
            for attr in ["src", "href"] {
                for (value, line) in attribute_values(text, attr) {
                    let value = value.split(['#', '?']).next().unwrap_or("");
                    // An address with a scheme (`data:`, `https:`) or from the root is not a file of the Studio.
                    if value.is_empty() || value.contains(':') || value.starts_with('/') {
                        continue;
                    }
                    let target = join_path(dir, value);
                    if !listing.files.iter().any(|f| f.path == target) {
                        out.push(finding(
                            "error",
                            local,
                            Some(line),
                            format!("{value} is not a file of the Studio (looked for {target})"),
                        ));
                    }
                }
            }
        }
    }
    let rank = |v: &Value| match v["severity"].as_str() {
        Some("error") => 0,
        Some("warning") => 1,
        _ => 2,
    };
    out.sort_by_key(rank);
    out.truncate(200);
    Ok(out)
}

/// `rel` as a path from `dir`, with `./` and `../` worked out; a way out of the Studio's folders
/// comes back as a path nothing matches.
fn join_path(dir: &str, rel: &str) -> String {
    let mut parts: Vec<&str> = if dir.is_empty() {
        Vec::new()
    } else {
        dir.split('/').collect()
    };
    for part in rel.split('/') {
        match part {
            "" | "." => {}
            ".." => {
                if parts.pop().is_none() {
                    return format!("../{rel}");
                }
            }
            other => parts.push(other),
        }
    }
    parts.join("/")
}
