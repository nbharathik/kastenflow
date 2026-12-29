//! Fetching from the web for the vault: which client an address goes to, and
//! an answer read in pieces up to a limit, so a huge one is never held whole.

use std::time::Duration;

use reqwest::header::{ACCEPT, CONTENT_TYPE};
use reqwest::{Response, Url};

use crate::chat::address::private;
use crate::chat::commands::ChatState;

/// An answer that sends nothing for this long is given up.
const STALLED: Duration = Duration::from_secs(30);

/// An address as a person types it: `example.com/x` is `https://example.com/x`.
pub(crate) fn address(url: &str) -> Result<String, String> {
    let url = url.trim();
    if url.is_empty() {
        return Err("Which page? Paste its address".into());
    }
    let url = if url.contains("://") {
        url.to_owned()
    } else {
        format!("https://{url}")
    };
    if !(url.starts_with("https://") || url.starts_with("http://"))
        || url.contains(char::is_whitespace)
    {
        return Err(format!("“{url}” is not a web address"));
    }
    Ok(url)
}

/// Whether the page the person asked for is on this computer or the local
/// network by the address they typed: an address like `192.168.1.20`, or a
/// name only a local network knows (`nas`, `printer.local`). Such a page is
/// theirs to clip, and the fetch may stay there. A public-looking name is
/// fetched as public however its name resolves, so a name that leads to a
/// local address, now or on a second look, is refused.
pub(super) fn asked_for_local(url: &str) -> bool {
    Url::parse(url).is_ok_and(|parsed| private(&parsed))
}

/// Asks for `url` (already read by `address`): over the public client, or the
/// local one when the person typed a local address. Only a successful answer
/// comes back.
pub(super) async fn ask(
    chat: &ChatState,
    url: &str,
    accept: &str,
    wait: Duration,
) -> Result<Response, String> {
    let client = if asked_for_local(url) {
        chat.local_web()?
    } else {
        chat.web()?
    };
    let response = client
        .get(url)
        .header(ACCEPT, accept)
        .timeout(wait)
        .send()
        .await
        .map_err(|e| format!("Could not reach {url}: {e}"))?;
    let status = response.status();
    if !status.is_success() {
        return Err(format!("{url} answered {status}"));
    }
    Ok(response)
}

/// What the answer says it is, in lower case; empty when it does not say.
pub(super) fn kind_of(response: &Response) -> String {
    response
        .headers()
        .get(CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_lowercase()
}

/// The rest of the answer after `start`, up to `most` bytes in all.
pub(super) async fn read(
    response: &mut Response,
    mut start: Vec<u8>,
    most: usize,
    too_big: &str,
) -> Result<Vec<u8>, String> {
    if response.content_length().is_some_and(|n| n > most as u64) {
        return Err(too_big.to_owned());
    }
    while let Some(piece) = piece(response).await? {
        if start.len() + piece.len() > most {
            return Err(too_big.to_owned());
        }
        start.extend_from_slice(&piece);
    }
    Ok(start)
}

/// The next piece of the answer; None at its end.
pub(super) async fn piece(response: &mut Response) -> Result<Option<Vec<u8>>, String> {
    match tokio::time::timeout(STALLED, response.chunk()).await {
        Ok(Ok(piece)) => Ok(piece.map(|bytes| bytes.to_vec())),
        Ok(Err(e)) => Err(format!("The page stopped coming: {e}")),
        Err(_) => Err("The page stopped coming".to_owned()),
    }
}

#[cfg(test)]
mod tests {
    use super::{address, asked_for_local};

    #[test]
    fn reads_addresses_as_people_type_them() {
        assert_eq!(address(" example.com/a ").unwrap(), "https://example.com/a");
        assert_eq!(address("http://example.com").unwrap(), "http://example.com");
        assert!(address("ftp://example.com").is_err());
        assert!(address("").is_err());
        assert!(address("two words").is_err());
    }

    #[test]
    fn knows_a_page_asked_for_on_this_computer_or_the_local_network() {
        assert!(asked_for_local("http://localhost:8080/wiki"));
        assert!(asked_for_local("http://192.168.1.20/notes"));
        assert!(asked_for_local("http://nas/"));
        assert!(!asked_for_local("https://93.184.215.14/article"));
        // A public-looking name counts as public, even one whose name
        // leads here: its fetch then refuses the local address.
        assert!(!asked_for_local("http://localtest.me/"));
        assert!(!asked_for_local("https://example.com/"));
    }
}
