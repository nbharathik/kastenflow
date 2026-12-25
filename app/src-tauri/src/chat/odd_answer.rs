//! Answers that are not what was asked for: a web page where an answer or an
//! error should be (a proxy, a sign-in page, the wrong address), or one piece
//! of JSON from a server that does not stream. They are told in words, never
//! shown as code, and never taken for a connection that dropped: asking again
//! would bring the same.

use serde_json::Value;

use super::errors::{FailKind, StreamError, Told, codes, said};

/// The most that is kept of an answer that brought no event: enough for any error.
const KEPT: usize = 64 * 1024;
/// The longest title of a page that is shown.
const TITLE: usize = 120;

/// `text` on one line, cut to `most` characters.
pub fn one_line(text: &str, most: usize) -> String {
    let words = text.split_whitespace().collect::<Vec<_>>().join(" ");
    match words.char_indices().nth(most) {
        Some((at, _)) => format!("{}…", words[..at].trim_end()),
        None => words,
    }
}

/// Whether `body` is a web page, or other markup, and not words.
pub fn is_page(body: &str) -> bool {
    body.trim_start_matches('\u{feff}')
        .trim_start()
        .starts_with('<')
}

/// The title of a web page: the words a person would see on it first.
pub fn page_title(page: &str) -> Option<String> {
    // Lower case for ASCII only, so every place in it is the same place in `page`.
    let lower = page.to_ascii_lowercase();
    let open = lower.find("<title")?;
    let from = open + lower[open..].find('>')? + 1;
    let to = from + lower[from..].find("</title")?;
    let plain = page[from..to]
        .replace("&nbsp;", " ")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&amp;", "&");
    let title = one_line(&plain, TITLE);
    (!title.is_empty()).then_some(title)
}

/// How an answer began that has brought no event yet.
#[derive(Debug, Default)]
pub struct Opening {
    bytes: Vec<u8>,
    /// An event came, so it is a stream after all.
    streamed: bool,
}

/// What is said of an answer that was no stream.
#[derive(Debug, PartialEq, Eq)]
pub struct Odd {
    pub told: Told,
    /// The server named an error that passes.
    pub passes: bool,
}

impl Opening {
    /// Takes in a piece of the answer; `events` is whether it completed any.
    pub fn take(&mut self, piece: &[u8], events: bool) {
        self.streamed |= events;
        if self.streamed {
            self.bytes = Vec::new();
            return;
        }
        let room = KEPT.saturating_sub(self.bytes.len());
        self.bytes
            .extend_from_slice(&piece[..piece.len().min(room)]);
    }

    /// What to say when the answer of `provider` ended without an event and
    /// was a page or JSON; none when it was a stream, or cut before it began.
    pub fn odd(&self, provider: &str) -> Option<Odd> {
        if self.streamed {
            return None;
        }
        let text = String::from_utf8_lossy(&self.bytes);
        if is_page(&text) {
            let title = page_title(&text)
                .map(|t| format!("A web page: “{t}”"))
                .unwrap_or_else(|| "A web page".to_owned());
            return Some(Odd {
                told: Told::new(
                    FailKind::Other,
                    format!(
                        "{provider} sent a web page instead of an answer. Check its address in Settings, and that no sign-in page or proxy is in the way."
                    ),
                    title,
                ),
                passes: false,
            });
        }
        let start = text.trim_start_matches('\u{feff}').trim_start();
        if !start.starts_with(['{', '[']) {
            return None;
        }
        let parsed: Value = serde_json::from_str(start).unwrap_or(Value::Null);
        let refused = ["error", "message", "detail"]
            .iter()
            .any(|key| !parsed[*key].is_null());
        if refused {
            let words = said(start);
            let [code, kind_type] = codes(start);
            let meant = StreamError::of(&code, &kind_type, &words);
            let told = Told::of(meant.kind, provider, None, &words);
            let told = match meant.kind {
                FailKind::Other => Told {
                    message: format!(
                        "{provider} could not take this request. Check its address in Settings, or choose another model."
                    ),
                    ..told
                },
                _ => told,
            };
            return Some(Odd {
                told,
                passes: meant.passes,
            });
        }
        Some(Odd {
            told: Told::new(
                FailKind::Other,
                format!(
                    "{provider} sent its answer in a way KastenFlow cannot read. Check its address in Settings."
                ),
                "One piece of JSON, not a stream",
            ),
            passes: false,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn odd(pieces: &[&str]) -> Option<Odd> {
        let mut opening = Opening::default();
        for piece in pieces {
            opening.take(piece.as_bytes(), false);
        }
        opening.odd("Home")
    }

    #[test]
    fn a_page_is_named_by_its_title() {
        let page = "\u{feff}\n<!DOCTYPE html><HTML><head>\n<Title lang=\"en\">Sign in\n to &amp; go on</Title></head>";
        assert!(is_page(page));
        assert_eq!(page_title(page).as_deref(), Some("Sign in to & go on"));
        assert_eq!(page_title("<html><body>No title"), None);
        assert_eq!(page_title("<title>  </title>"), None);
        assert_eq!(
            page_title("<title>İ é</title>").as_deref(),
            Some("İ é"),
            "letters whose lower case is longer do not move the cut"
        );
        assert!(!is_page("Bad gateway"));
        let told = odd(&["<html><title>Welcome</ti", "tle>"]).unwrap();
        assert!(
            told.told
                .message
                .starts_with("Home sent a web page instead")
        );
        assert_eq!(told.told.detail.as_deref(), Some("A web page: “Welcome”"));
    }

    #[test]
    fn json_is_an_error_when_it_says_so_and_else_an_answer_that_was_not_streamed() {
        let told = odd(&[r#"{"error":"Unexpected endpoint or method. (POST /chat/completions)"}"#])
            .unwrap()
            .told;
        assert!(
            told.message.starts_with("Home could not take this request"),
            "{}",
            told.message
        );
        assert_eq!(
            told.detail.as_deref(),
            Some("Unexpected endpoint or method. (POST /chat/completions)")
        );
        let busy =
            odd(&[r#"{"error":{"type":"overloaded_error","message":"Overloaded"}}"#]).unwrap();
        assert_eq!((busy.told.kind, busy.passes), (FailKind::Connection, true));
        let whole = odd(&[r#"{"choices":[{"message":{"content":"Hello"}}]}"#]).unwrap();
        assert!(whole.told.detail.unwrap().contains("not a stream"));
        assert!(!whole.passes);
    }

    #[test]
    fn a_stream_or_one_cut_before_it_began_is_not_odd() {
        assert_eq!(odd(&[]), None);
        assert_eq!(odd(&[": keep-alive\n\n"]), None);
        assert_eq!(odd(&["upstream closed"]), None);
        let mut opening = Opening::default();
        opening.take(b"{\"error\":\"x\"}", false);
        opening.take(b"data: {}\n\n", true);
        assert_eq!(opening.odd("Home"), None);
        // However much comes without an event, only its start is kept.
        let mut opening = Opening::default();
        for _ in 0..100 {
            opening.take(&[b'x'; 10_000], false);
        }
        assert_eq!(opening.bytes.len(), KEPT);
    }
}
