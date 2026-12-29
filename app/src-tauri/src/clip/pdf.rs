//! A PDF from the web, kept in `sources/` with the address it came from.

use std::sync::Arc;
use std::time::Duration;

use kasten_core::sources::MAX_SOURCE_BYTES;
use kasten_core::{Instant, Kasten};
use reqwest::Url;
use reqwest::header::CONTENT_DISPOSITION;
use serde::Serialize;

use super::fetch::{address, ask, kind_of, piece, read};
use crate::chat::commands::ChatState;
use crate::commands::assets::percent_decode;
use crate::commands::notes::HUMAN;

/// How a PDF starts.
pub(super) const MAGIC: &[u8] = b"%PDF-";
/// A big scan over a slow line takes a while; one that stops coming is given
/// up long before this.
const WAIT: Duration = Duration::from_secs(5 * 60);
/// The longest name taken from the web, in characters.
const MAX_NAME: usize = 120;
/// The parts of an address that let whoever has it in, as signed links and
/// sign-ins write them. The address is kept in the vault, so they are not.
const SECRETS: &[&str] = &[
    "token",
    "signature",
    "sig",
    "credential",
    "password",
    "secret",
    "apikey",
    "api_key",
    "auth",
    "session",
];

/// A PDF fetched from the web.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FetchedSource {
    /// Where it is in the vault.
    pub path: String,
    /// The same PDF was there before.
    pub already: bool,
}

pub(super) fn is_pdf_kind(kind: &str) -> bool {
    let kind = kind.split(';').next().unwrap_or("").trim();
    matches!(kind, "application/pdf" | "application/x-pdf")
}

/// Fetches the PDF at `url` and keeps it in `sources/`. Its name comes from the
/// answer, else from the address, else it is `title` (that of the tab it was
/// seen in, or empty).
pub(crate) async fn keep_pdf(
    chat: &ChatState,
    kasten: Arc<Kasten>,
    url: &str,
    title: &str,
) -> Result<FetchedSource, String> {
    let (ask_for, remember) = addresses(&address(url)?)?;
    let mut response = ask(chat, &ask_for, "application/pdf,*/*;q=0.5", WAIT).await?;
    let kind = kind_of(&response);
    let start = first_bytes(&mut response).await?;
    // The bytes decide: a page to sign in on is often sent as whatever was asked for.
    if !start.starts_with(MAGIC) {
        return Err(match kind.split(';').next().unwrap_or("") {
            "" | "application/pdf" => "That address does not lead to a PDF".to_owned(),
            "text/html" => "That address leads to a web page, not a PDF. You may have to sign in there: download the PDF and drop it on KastenFlow".to_owned(),
            other => format!("That address is not a PDF but {other}"),
        });
    }
    let named = response
        .headers()
        .get(CONTENT_DISPOSITION)
        .and_then(|value| disposition_name(&String::from_utf8_lossy(value.as_bytes())));
    let name = file_name(named, &remember, title);
    let too_big = format!(
        "That PDF is over {} MB; keep big files outside the vault",
        MAX_SOURCE_BYTES / 1024 / 1024
    );
    let bytes = read(&mut response, start, MAX_SOURCE_BYTES, &too_big).await?;
    tauri::async_runtime::spawn_blocking(move || {
        crate::crash::caught(|| {
            kasten
                .import_source_from(&HUMAN, &name, &bytes, Some(&remember), Instant::now())
                .map(|(path, already)| FetchedSource { path, already })
                .map_err(|e| e.to_string())
        })
    })
    .await
    .map_err(crate::crash::joined)?
}

/// The answer's start, long enough to know a PDF by (a piece may be shorter).
async fn first_bytes(response: &mut reqwest::Response) -> Result<Vec<u8>, String> {
    let mut start = Vec::new();
    while start.len() < MAGIC.len() {
        let Some(more) = piece(response).await? else {
            break;
        };
        start.extend_from_slice(&more);
    }
    Ok(start)
}

/// The address to ask for the PDF at `url`, and the one to remember. A name
/// and password in it are neither sent nor kept, and what lets someone in by the
/// address alone is not kept. A paper's page on arXiv stands for its PDF.
fn addresses(url: &str) -> Result<(String, String), String> {
    let mut parsed = Url::parse(url).map_err(|_| "That is not a web address".to_owned())?;
    // Only an address without a site cannot be cleared, and it is refused here.
    if parsed.host_str().is_none()
        || parsed.set_username("").is_err()
        || parsed.set_password(None).is_err()
    {
        return Err("That is not a web address".to_owned());
    }
    parsed.set_fragment(None);
    if matches!(
        parsed.host_str(),
        Some("arxiv.org" | "www.arxiv.org" | "export.arxiv.org")
    ) && let Some(paper) = parsed.path().strip_prefix("/abs/").map(str::to_owned)
    {
        parsed.set_path(&format!("/pdf/{paper}"));
        parsed.set_query(None);
    }
    let ask_for = parsed.to_string();
    let secret = |name: &str| {
        let name = name.to_ascii_lowercase();
        name == "key" || SECRETS.iter().any(|part| name.contains(part))
    };
    if parsed.query_pairs().any(|(name, _)| secret(&name)) {
        let kept: Vec<(String, String)> = parsed
            .query_pairs()
            .filter(|(name, _)| !secret(name))
            .map(|(name, value)| (name.into_owned(), value.into_owned()))
            .collect();
        parsed.set_query(None);
        if !kept.is_empty() {
            parsed.query_pairs_mut().extend_pairs(kept);
        }
    }
    Ok((ask_for, parsed.to_string()))
}

/// The file name in a `Content-Disposition` header: `filename*` (UTF-8,
/// percent-encoded) before `filename`.
fn disposition_name(header: &str) -> Option<String> {
    let field = |wanted: &str| -> Option<String> {
        let mut rest = header;
        while let Some((_, after)) = rest.split_once(';') {
            rest = after.trim_start();
            let (name, value) = rest.split_once('=')?;
            if !name.trim().eq_ignore_ascii_case(wanted) {
                continue;
            }
            let value = value.trim_start();
            // A name in quotes may hold a semicolon.
            return Some(match value.strip_prefix('"') {
                Some(quoted) => quoted.split('"').next().unwrap_or("").to_owned(),
                None => value.split(';').next().unwrap_or("").trim().to_owned(),
            });
        }
        None
    };
    let wide = field("filename*").and_then(|value| {
        let mut parts = value.splitn(3, '\'');
        let set = parts.next()?;
        let name = parts.nth(1)?;
        set.eq_ignore_ascii_case("utf-8")
            .then(|| percent_decode(name))
            .flatten()
    });
    wide.or_else(|| field("filename"))
        .filter(|name| !name.trim().is_empty())
}

/// The last part of an address's path, as words; None when it has none.
pub(super) fn last_part(url: &str) -> Option<String> {
    let parsed = Url::parse(url).ok()?;
    let part = parsed.path_segments()?.rfind(|part| !part.is_empty())?;
    Some(percent_decode(part).unwrap_or_else(|| part.to_owned()))
}

/// `name` without a folder, control characters and more length than a name
/// has, ending in `.pdf`; None when no letter or digit is left to name it by.
fn as_pdf_name(name: &str) -> Option<String> {
    let name: String = name
        .rsplit(['/', '\\'])
        .next()
        .unwrap_or(name)
        .chars()
        .filter(|c| !c.is_control())
        .collect();
    let name = name.trim();
    let stem = match name.get(name.len().saturating_sub(4)..) {
        Some(end) if end.eq_ignore_ascii_case(".pdf") => &name[..name.len() - 4],
        _ => name,
    };
    let stem: String = stem.trim().chars().take(MAX_NAME).collect();
    stem.chars()
        .any(char::is_alphanumeric)
        .then(|| format!("{}.pdf", stem.trim()))
}

fn file_name(named: Option<String>, url: &str, title: &str) -> String {
    let part = last_part(url);
    let ends = |part: &String| part.to_ascii_lowercase().ends_with(".pdf");
    // "download" or "view" in an address says nothing; the tab's title does.
    let telling = part.clone().filter(ends);
    named
        .as_deref()
        .and_then(as_pdf_name)
        .or_else(|| telling.as_deref().and_then(as_pdf_name))
        .or_else(|| as_pdf_name(&title.replace(['/', '\\'], " ")))
        .or_else(|| part.as_deref().and_then(as_pdf_name))
        .unwrap_or_else(|| "Paper.pdf".to_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn nothing_that_lets_someone_in_is_kept_with_the_address() {
        let (ask, keep) = addresses(
            "https://me:pw@example.com/a.pdf?id=7&X-Amz-Signature=ab&access_token=cd#page=3",
        )
        .unwrap();
        assert_eq!(
            ask,
            "https://example.com/a.pdf?id=7&X-Amz-Signature=ab&access_token=cd"
        );
        assert_eq!(keep, "https://example.com/a.pdf?id=7");
        let (ask, keep) = addresses("https://example.com/a.pdf?q=a%20b").unwrap();
        assert_eq!(
            (ask.as_str(), &ask),
            ("https://example.com/a.pdf?q=a%20b", &keep)
        );
    }

    #[test]
    fn a_papers_page_on_arxiv_leads_to_its_pdf() {
        for (page, pdf) in [
            (
                "https://arxiv.org/abs/2401.00001v2",
                "https://arxiv.org/pdf/2401.00001v2",
            ),
            (
                "https://arxiv.org/abs/math/0211159",
                "https://arxiv.org/pdf/math/0211159",
            ),
            (
                "https://arxiv.org/pdf/2401.00001",
                "https://arxiv.org/pdf/2401.00001",
            ),
            ("https://example.com/abs/1", "https://example.com/abs/1"),
        ] {
            assert_eq!(addresses(page).unwrap().0, pdf);
        }
    }

    #[test]
    fn a_pdf_is_named_by_the_answer_then_the_address_then_the_title() {
        let name =
            |header: &str, url: &str, title: &str| file_name(disposition_name(header), url, title);
        let url = "https://example.com/files/my%20paper.pdf";
        assert_eq!(
            name("attachment; filename=\"a; b.pdf\"", url, "T"),
            "a; b.pdf"
        );
        assert_eq!(
            name(
                "attachment; filename=x.pdf; filename*=UTF-8''%C3%BCber.pdf",
                url,
                "T"
            ),
            "über.pdf"
        );
        assert_eq!(
            name("attachment; filename=\"../../etc/x\"", url, "T"),
            "x.pdf"
        );
        assert_eq!(name("inline", url, "T"), "my paper.pdf");
        let plain = "https://example.com/download?id=1";
        assert_eq!(name("", plain, "On and/or graphs"), "On and or graphs.pdf");
        assert_eq!(name("", plain, ""), "download.pdf");
        assert_eq!(name("", "https://example.com/", " "), "Paper.pdf");
        assert_eq!(
            name("", "https://arxiv.org/pdf/2401.00001", ""),
            "2401.00001.pdf"
        );
    }

    #[test]
    fn a_pdf_is_known_by_its_kind() {
        assert!(is_pdf_kind("application/pdf; charset=binary"));
        assert!(!is_pdf_kind("text/html"));
        assert!(!is_pdf_kind(""));
    }
}
