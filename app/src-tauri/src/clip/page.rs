//! A web page read from its address: all of it to keep, or only as far as its
//! title. An address that turns out to be a PDF is told apart, so that the PDF
//! is kept as what it is.

use std::time::Duration;

use reqwest::Response;

use super::charset;
use super::fetch::{ask, kind_of, piece, read};
use super::pdf::{MAGIC, is_pdf_kind};
use crate::chat::commands::ChatState;

/// Pages bigger than this are not web articles.
const MAX_PAGE: usize = 8 * 1024 * 1024;
/// A page read for its title alone is read no further than this.
const TITLE_READ: usize = 512 * 1024;
const HEAD_END: &[u8] = b"</head>";
const WAIT: Duration = Duration::from_secs(30);
const ACCEPT: &str = "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5";

/// What an address led to.
pub(crate) enum Page {
    /// A web page: the address it landed on, and its text.
    Text { landed: String, html: String },
    /// A PDF, of which nothing more was read.
    Pdf,
}

/// Why an answer of this kind is no web page; None when it may be one.
fn not_a_page(kind: &str) -> Option<String> {
    (!kind.is_empty() && !kind.contains("html")).then(|| {
        format!(
            "That address is not a web page but {}",
            kind.split(';').next().unwrap_or(kind)
        )
    })
}

/// Whether `bytes` hold the end of a page's head, where its title is.
fn head_done(bytes: &[u8]) -> bool {
    bytes
        .windows(HEAD_END.len())
        .any(|w| w.eq_ignore_ascii_case(HEAD_END))
}

/// The page at `url` (already read by `address`), or that it is a PDF. The
/// browser tab's "Capture page" reads a page the same way.
pub(crate) async fn page_at(chat: &ChatState, url: &str) -> Result<Page, String> {
    let mut response = ask(chat, url, ACCEPT, WAIT).await?;
    let kind = kind_of(&response);
    if is_pdf_kind(&kind) {
        return Ok(Page::Pdf);
    }
    // Some servers send every file as "bytes": the first of them tell.
    let start = piece(&mut response).await?.unwrap_or_default();
    if start.starts_with(MAGIC) {
        return Ok(Page::Pdf);
    }
    if let Some(why) = not_a_page(&kind) {
        return Err(why);
    }
    let landed = response.url().to_string();
    let bytes = read(
        &mut response,
        start,
        MAX_PAGE,
        "That page is too big to keep",
    )
    .await?;
    Ok(Page::Text {
        landed,
        html: charset::decode(&bytes, Some(&kind)),
    })
}

/// The title of the page at `url`, read up to its head or the first 512 KB,
/// whichever comes first.
pub(super) async fn title_at(chat: &ChatState, url: &str) -> Result<String, String> {
    let mut response: Response = ask(chat, url, ACCEPT, WAIT).await?;
    let kind = kind_of(&response);
    if let Some(why) = not_a_page(&kind) {
        return Err(why);
    }
    let landed = response.url().to_string();
    let mut bytes = Vec::new();
    while bytes.len() < TITLE_READ {
        let Some(piece) = piece(&mut response).await? else {
            break;
        };
        // An end tag may fall across two pieces: look from just before this one.
        let from = bytes.len().saturating_sub(HEAD_END.len() - 1);
        bytes.extend_from_slice(&piece);
        if head_done(&bytes[from..]) {
            break;
        }
    }
    bytes.truncate(TITLE_READ);
    Ok(kasten_core::clip::title_of(
        &landed,
        &charset::decode(&bytes, Some(&kind)),
    ))
}

#[cfg(test)]
mod tests {
    use super::{head_done, not_a_page};

    #[test]
    fn knows_where_a_pages_head_ends() {
        assert!(head_done(b"<html><head><title>x</title></head><body>"));
        assert!(head_done(b"<TITLE>x</TITLE></HEAD>"));
        assert!(!head_done(b"<html><head><title>x</title>"));
        assert!(!head_done(b""));
    }

    #[test]
    fn only_html_or_an_answer_that_does_not_say_is_a_page() {
        assert!(not_a_page("text/html; charset=utf-8").is_none());
        assert!(not_a_page("application/xhtml+xml").is_none());
        assert!(not_a_page("").is_none());
        assert!(not_a_page("image/png").unwrap().ends_with("image/png"));
    }
}
