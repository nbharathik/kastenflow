//! "Keep this PDF": the app fetches the PDF a tab shows, itself, into
//! `sources/`. That can take minutes, and a browser gives up on an answer (and
//! may stop the extension) long before: so the fetching goes on by itself, an
//! answer that takes long says "still fetching", and the extension asks again
//! with the same id until it hears how it went.

use std::collections::VecDeque;
use std::future::Future;
use std::pin::Pin;
use std::sync::Arc;
use std::time::Duration;

use hyper::StatusCode;
use serde::Deserialize;
use serde_json::json;
use tokio::sync::watch;

use super::api::{Reply, strict, vault, web_address};
use super::shared::{Shared, held};

/// How long one request waits for the PDF before it says "still fetching".
const PATIENCE: Duration = Duration::from_secs(15);
/// How many are fetched at once, and how many are remembered.
const AT_ONCE: usize = 4;
const MOST: usize = 50;

/// What became of a PDF: where it is, and whether it was there already.
pub(super) type Fetched = Result<(String, bool), String>;
/// Fetches the PDF at an address (with the tab's title) into the open vault.
pub(super) type PdfFn =
    Box<dyn Fn(String, String) -> Pin<Box<dyn Future<Output = Fetched> + Send>> + Send + Sync>;

/// The PDFs asked for lately, by the request that asked.
#[derive(Default)]
pub(super) struct Pdfs(VecDeque<(String, watch::Receiver<Option<Fetched>>)>);

impl Pdfs {
    fn running(&self) -> usize {
        self.0.iter().filter(|(_, r)| r.borrow().is_none()).count()
    }

    fn find(&self, key: &str) -> Option<watch::Receiver<Option<Fetched>>> {
        let (_, heard) = self.0.iter().find(|(known, _)| known == key)?;
        Some(heard.clone())
    }

    fn add(&mut self, key: String, heard: watch::Receiver<Option<Fetched>>) {
        if self.0.len() >= MOST
            && let Some(done) = self.0.iter().position(|(_, r)| r.borrow().is_some())
        {
            self.0.remove(done);
        }
        self.0.push_back((key, heard));
    }

    fn forget(&mut self, key: &str) {
        self.0.retain(|(known, _)| known != key);
    }
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct PdfBody {
    url: String,
    #[serde(default)]
    title: String,
}

/// Fetches a PDF once, however often it is asked for by the same request
/// (`clip`), and answers how it went or that it still goes on.
pub(super) async fn keep(shared: &Arc<Shared>, clip: Option<&str>, body: &[u8]) -> Reply {
    let request: PdfBody = match strict(body) {
        Ok(request) => request,
        Err(reply) => return reply,
    };
    let Some(url) = web_address(&request.url) else {
        return Reply::no(
            StatusCode::UNPROCESSABLE_ENTITY,
            "A PDF is kept from a web address, and that is not one",
        );
    };
    if let Err(reply) = vault(shared) {
        return reply;
    }
    let Some(fetch) = shared.pdfs.as_ref() else {
        return Reply::no(
            StatusCode::SERVICE_UNAVAILABLE,
            "KastenFlow cannot fetch a PDF now",
        );
    };
    let title: String = request
        .title
        .chars()
        .filter(|c| !c.is_control())
        .take(300)
        .collect();
    let key = clip.map_or_else(|| url.clone(), str::to_owned);
    let mut heard = {
        let mut asked = held(&shared.fetching);
        match asked.find(&key) {
            Some(heard) => heard,
            None => {
                if asked.running() >= AT_ONCE {
                    // Said of PDFs alone: the browser goes on with its other clips.
                    return Reply::no(
                        StatusCode::CONFLICT,
                        "KastenFlow is fetching other PDFs. Try again in a minute",
                    );
                }
                let (tell, heard) = watch::channel(None);
                asked.add(key.clone(), heard.clone());
                let work = fetch(url.clone(), title.clone());
                let shared = Arc::clone(shared);
                tokio::spawn(async move {
                    // A task of its own, so that a panic in it is an answer too.
                    let done = tokio::spawn(work).await.unwrap_or_else(|_| {
                        Err("KastenFlow hit a problem it did not expect".to_owned())
                    });
                    if let Ok((path, false)) = &done {
                        (shared.changed)(vec![path.clone()]);
                    }
                    let _ = tell.send(Some(done));
                });
                heard
            }
        }
    };
    let done = tokio::time::timeout(PATIENCE, heard.wait_for(Option::is_some)).await;
    let done = match done {
        Ok(Ok(done)) => done.clone(),
        Ok(Err(_)) => Some(Err("KastenFlow stopped fetching it".to_owned())),
        Err(_) => None,
    };
    match done {
        None => Reply {
            status: StatusCode::ACCEPTED,
            body: json!({ "ok": false, "fetching": true }),
        },
        Some(Ok((path, already))) => {
            let file = path.rsplit('/').next().unwrap_or(&path).to_owned();
            Reply::ok(json!({
                "ok": true,
                "path": path,
                "title": if title.trim().is_empty() { file } else { title },
                "place": "Sources",
                "already": already,
            }))
        }
        Some(Err(why)) => {
            // Asked for once more, it is fetched once more.
            held(&shared.fetching).forget(&key);
            Reply::no(
                StatusCode::UNPROCESSABLE_ENTITY,
                format!(
                    "The site did not hand over the PDF. Download it and drop it into KastenFlow. ({})",
                    why.trim_end_matches('.')
                ),
            )
        }
    }
}
