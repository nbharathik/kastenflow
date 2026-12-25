//! What the routes do once the door has let a request in: pair, list where a
//! capture can go, and keep one (a picture of an area is in `picture.rs`, a
//! PDF in `pdfs.rs`). The routes only add: nothing here
//! reads a note's text, changes or deletes anything. A capture is one
//! `capture_web` op, so it is one commit that Undo takes back.

use std::time::Instant;

use hyper::StatusCode;
use kasten_core::clip::{Existing, OwnWords, Target, WebCapture};
use kasten_core::history::Actor;
use kasten_core::{Kasten, NoteFile};
use serde::Deserialize;
use serde::de::DeserializeOwned;
use serde_json::{Value, json};

use super::repeats::Seen;
use super::shared::{Shared, held};
use super::store::{Paired, hash, new_id, new_token};

/// How the captures from the extension are marked (`via:` on the card).
pub(super) const VIA: &str = "extension";
/// The most recent pages offered as places to quote into.
const RECENT_PAGES: usize = 15;
/// The longest label an extension may give itself.
const MAX_LABEL: usize = 40;

/// What a route answers.
pub(super) struct Reply {
    pub status: StatusCode,
    pub body: Value,
}

impl Reply {
    pub fn ok(body: Value) -> Reply {
        Reply {
            status: StatusCode::OK,
            body,
        }
    }

    /// The answer for a note that a capture was kept in.
    pub fn kept(note: &NoteFile, target: &Target) -> Reply {
        let place = match target {
            Target::Inbox => "Captures".to_owned(),
            Target::Project(name) => name.clone(),
            Target::Page { .. } => note.meta.title.clone(),
        };
        Reply::ok(json!({
            "ok": true,
            "path": note.meta.path,
            "title": note.meta.title,
            "place": place,
        }))
    }

    /// Not now: KastenFlow is busy with this clip or with others like it. The
    /// extension keeps it, and need not hold back the clips behind it.
    pub fn keeping(why: &str) -> Reply {
        Reply {
            status: StatusCode::TOO_MANY_REQUESTS,
            body: json!({ "error": why, "keeping": true }),
        }
    }

    pub fn no(status: StatusCode, why: impl Into<String>) -> Reply {
        Reply {
            status,
            body: json!({ "error": why.into() }),
        }
    }
}

/// `body` as a `T`: a JSON object (serde would also read an array as a
/// struct's fields in order), whole, with no field it does not know and none twice.
pub(super) fn strict<T: DeserializeOwned>(body: &[u8]) -> Result<T, Reply> {
    if body.iter().find(|b| !b.is_ascii_whitespace()) != Some(&b'{') {
        return Err(bad("That request is not a JSON object"));
    }
    serde_json::from_slice(body).map_err(|e| {
        Reply::no(
            StatusCode::BAD_REQUEST,
            format!("That request is not what KastenFlow expects: {e}"),
        )
    })
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct PairBody {
    code: String,
    #[serde(default)]
    label: Option<String>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct TargetBody {
    kind: String,
    #[serde(default)]
    project: Option<String>,
    #[serde(default)]
    path: Option<String>,
    #[serde(default)]
    heading: Option<String>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct CaptureBody {
    url: String,
    #[serde(default)]
    title: String,
    #[serde(default)]
    html: Option<String>,
    #[serde(default)]
    text: Option<String>,
    #[serde(default)]
    target: Option<TargetBody>,
    #[serde(default)]
    tags: Vec<String>,
    /// The person's own words, from the popup's field and never from the page.
    #[serde(default)]
    note: Option<String>,
    /// When they were written, on this computer's clock (`2026-12-25T10:00`).
    #[serde(default)]
    noted: Option<String>,
    /// Keep a card even though the page is already saved: it is then a new
    /// card that points back at the first (a snapshot).
    #[serde(default)]
    again: bool,
    /// "Save as paper": the tags the page describes itself by. Nothing is kept
    /// for it; the window is handed a form to check and add the paper from.
    #[serde(default)]
    paper: Option<PaperBody>,
}

/// The page's `<meta>` tags and JSON-LD, as the extension read them.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct PaperBody {
    #[serde(default)]
    meta: Vec<(String, String)>,
    #[serde(default)]
    ld: Vec<String>,
}

/// The most tags, JSON-LD scripts and characters of each that a paper is read from.
const MOST_TAGS: usize = 400;
const MOST_LD: usize = 10;
const TAG_NAME: usize = 100;
const TAG_VALUE: usize = 6000;
const LD_SIZE: usize = 100_000;

pub(super) fn bad(why: &str) -> Reply {
    Reply::no(StatusCode::BAD_REQUEST, why)
}

/// Where a capture goes, or why the request names no place.
pub(super) fn target_of(body: Option<TargetBody>) -> Result<Target, Reply> {
    let Some(body) = body else {
        return Ok(Target::Inbox);
    };
    let wants = |kept: &[&Option<String>]| kept.iter().all(|v| v.is_none());
    match body.kind.as_str() {
        "inbox" if wants(&[&body.project, &body.path, &body.heading]) => Ok(Target::Inbox),
        "project" if wants(&[&body.path, &body.heading]) => match body.project {
            Some(name) if !name.trim().is_empty() => Ok(Target::Project(name)),
            _ => Err(bad("A project target names the project")),
        },
        "page" if wants(&[&body.project]) => match body.path {
            Some(path)
                if kasten_core::note_name::is_note(&path)
                    && !path.contains(['\\', '\0'])
                    && !path.contains("..") =>
            {
                Ok(Target::Page {
                    path,
                    heading: body.heading,
                })
            }
            _ => Err(bad("A page target names the page's path")),
        },
        "inbox" | "project" | "page" => Err(bad("That place has a field it does not use")),
        _ => Err(bad("A place is the inbox, a project or a page")),
    }
}

/// A label for the paired list: what the extension calls itself, without
/// control characters and not too long.
fn clean_label(label: &str) -> String {
    let text: String = label
        .chars()
        .filter(|c| !c.is_control())
        .take(MAX_LABEL)
        .collect();
    let text = text.trim();
    if text.is_empty() {
        "Browser".to_owned()
    } else {
        text.to_owned()
    }
}

/// Takes a pairing code and, if it is right, gives the extension a token
/// that is shown this once. `origin` is the extension's own, from the door.
pub(super) fn pair(shared: &Shared, origin: &str, body: &[u8], now: Instant, at_ms: u64) -> Reply {
    let request: PairBody = match strict(body) {
        Ok(request) => request,
        Err(reply) => return reply,
    };
    if !held(&shared.store).has_room_for(origin) {
        return Reply::no(
            StatusCode::CONFLICT,
            "Too many extensions are paired. Revoke one in KastenFlow's Settings first",
        );
    }
    if let Err(refused) = held(&shared.pairing).attempt(&request.code, now) {
        return Reply::no(StatusCode::FORBIDDEN, refused.words());
    }
    let (token, id) = match (new_token(), new_id()) {
        (Ok(token), Ok(id)) => (token, id),
        (Err(why), _) | (_, Err(why)) => {
            return Reply::no(StatusCode::INTERNAL_SERVER_ERROR, why);
        }
    };
    let paired = Paired {
        id: id.clone(),
        label: clean_label(request.label.as_deref().unwrap_or("")),
        origin: origin.to_owned(),
        token_hash: hash(&token),
        paired_at: at_ms,
    };
    if let Err(why) = held(&shared.store).add(paired) {
        return Reply::no(StatusCode::INTERNAL_SERVER_ERROR, why);
    }
    let vault = (shared.vault)()
        .map(|kasten| kasten.config().name.clone())
        .unwrap_or_default();
    Reply::ok(json!({ "token": token, "id": id, "vault": vault }))
}

/// The open vault, or the reply that says it is not there.
pub(super) fn vault(shared: &Shared) -> Result<std::sync::Arc<Kasten>, Reply> {
    (shared.vault)().map_err(|why| Reply::no(StatusCode::SERVICE_UNAVAILABLE, why))
}

/// Where a capture can go: the inbox, the projects and the pages touched
/// lately, by name and path only (never a word of a note's text). With
/// `wanted`, the pages whose title has all of its words, or the one at that path.
pub(super) fn targets(shared: &Shared, wanted: Option<&str>) -> Reply {
    let kasten = match vault(shared) {
        Ok(kasten) => kasten,
        Err(reply) => return reply,
    };
    let listed = crate::crash::caught(|| kasten.list().map_err(|e| e.to_string()));
    let notes = match listed {
        Ok(notes) => notes,
        Err(why) => return Reply::no(StatusCode::INTERNAL_SERVER_ERROR, why),
    };
    let mut projects: Vec<(&str, &str)> = notes
        .iter()
        .filter(|n| n.kind == "project")
        .filter_map(|n| Some((n.project.as_deref()?, n.title.as_str())))
        .collect();
    projects.sort_by_key(|(slug, title)| (title.to_lowercase(), *slug));
    projects.dedup_by_key(|(slug, _)| *slug);
    let mut pages: Vec<_> = notes
        .iter()
        .filter(|n| matches!(n.kind.as_str(), "page" | "card"))
        .collect();
    if let Some(wanted) = wanted {
        let words = wanted.to_lowercase();
        pages.retain(|n| {
            let title = n.title.to_lowercase();
            n.path == wanted || words.split_whitespace().all(|word| title.contains(word))
        });
    }
    pages.sort_by(|a, b| {
        b.modified
            .cmp(&a.modified)
            .then_with(|| a.path.cmp(&b.path))
    });
    pages.truncate(RECENT_PAGES);
    Reply::ok(json!({
        "vault": kasten.config().name.clone(),
        "inbox": { "name": "Captures" },
        "projects": projects.iter().map(|(id, name)| json!({ "id": id, "name": name })).collect::<Vec<_>>(),
        "pages": pages.iter().map(|n| json!({ "path": n.path, "title": n.title })).collect::<Vec<_>>(),
    }))
}

/// The answer for a page that is already saved: nothing is written, and the
/// notes it is saved in are named so the person can choose to save another
/// snapshot (a request with `"again": true`).
fn already_saved(found: &[kasten_core::NoteMeta]) -> Reply {
    let existing: Vec<Existing> = found.iter().map(Existing::from).collect();
    let when = existing
        .first()
        .and_then(|e| e.captured.as_deref())
        .map(|day| format!(" on {day}"))
        .unwrap_or_default();
    Reply {
        status: StatusCode::CONFLICT,
        body: json!({ "error": format!("Already saved{when}"), "existing": existing }),
    }
}

/// `url` as a whole web address with no name or password in it.
pub(super) fn web_address(url: &str) -> Option<String> {
    let parsed = tauri::Url::parse(url.trim()).ok()?;
    let fine = matches!(parsed.scheme(), "http" | "https")
        && parsed.host_str().is_some()
        && parsed.username().is_empty()
        && parsed.password().is_none();
    fine.then(|| parsed.to_string())
}

/// The note an op made, or the reply that says why there is none.
pub(super) fn kept_or_why(
    made: Result<kasten_core::Result<NoteFile>, String>,
) -> Result<NoteFile, Reply> {
    use kasten_core::Error;
    match made {
        Ok(Ok(note)) => Ok(note),
        Ok(Err(Error::NotFound(what))) => Err(Reply::no(
            StatusCode::NOT_FOUND,
            format!("There is no {what}"),
        )),
        Ok(Err(Error::Invalid(why))) => Err(Reply::no(StatusCode::UNPROCESSABLE_ENTITY, why)),
        Ok(Err(other)) => Err(Reply::no(
            StatusCode::INTERNAL_SERVER_ERROR,
            other.to_string(),
        )),
        Err(why) => Err(Reply::no(StatusCode::INTERNAL_SERVER_ERROR, why)),
    }
}

/// Hands a paper's tags to the window, which reads them as data and shows a
/// form to check; nothing is written here, so there is nothing to undo.
fn hand_over(shared: &Shared, url: &str, title: &str, paper: PaperBody) -> Reply {
    let Some(tell) = shared.papers.as_ref() else {
        return Reply::no(
            StatusCode::SERVICE_UNAVAILABLE,
            "KastenFlow has no window to show a paper in",
        );
    };
    // The address is the browser's own, a whole one: not something typed that is assumed to be https.
    let Some(address) = web_address(url) else {
        return Reply::no(
            StatusCode::UNPROCESSABLE_ENTITY,
            "A paper is saved from a web page: that is not a web address",
        );
    };
    let too_many = paper.meta.len() > MOST_TAGS
        || paper.ld.len() > MOST_LD
        || paper
            .meta
            .iter()
            .any(|(name, value)| name.len() > TAG_NAME || value.len() > TAG_VALUE)
        || paper.ld.iter().any(|text| text.len() > LD_SIZE);
    if too_many {
        return Reply::no(
            StatusCode::PAYLOAD_TOO_LARGE,
            "That page has more tags than a paper is read from",
        );
    }
    let title: String = title
        .chars()
        .filter(|c| !c.is_control())
        .take(300)
        .collect();
    let meta = json!({ "meta": paper.meta, "ld": paper.ld }).to_string();
    tell(json!({ "url": address, "title": title, "meta": meta }));
    Reply::ok(json!({
        "ok": true,
        "path": "",
        "title": title,
        "place": "KastenFlow, to check as a paper",
    }))
}

/// What keeps one kind of capture.
pub(super) type Keep = fn(&Shared, &[u8]) -> Reply;

/// Keeps a capture once, however often the browser sends it: `clip` names it, and
/// one that was kept already gets the same answer again.
pub(super) fn capture(shared: &Shared, clip: Option<&str>, body: &[u8], keep: Keep) -> Reply {
    let Some(clip) = clip else {
        return keep(shared, body);
    };
    match held(&shared.repeats).begin(clip) {
        Seen::New => {}
        Seen::Kept(answer) => return Reply::ok(answer),
        Seen::Now => {
            return Reply::keeping("KastenFlow is still keeping that. Try again in a minute");
        }
    }
    // Whatever goes wrong inside, the clip is not taken for one that is still being kept.
    let reply = crate::crash::caught(|| Ok(keep(shared, body)))
        .unwrap_or_else(|why| Reply::no(StatusCode::INTERNAL_SERVER_ERROR, why));
    let kept = (reply.status == StatusCode::OK).then(|| reply.body.clone());
    held(&shared.repeats).end(clip, kept);
    reply
}

/// Keeps a capture: a card in the inbox or a project, or a quote added to a
/// page. One commit; a refusal writes nothing. A page already saved in a card
/// is answered with 409 and the cards it is saved in, unless the request says
/// `again`, which saves a snapshot that points back at the first card. A request
/// with a `paper` keeps nothing: it hands the page's tags to the window.
pub(super) fn keep(shared: &Shared, body: &[u8]) -> Reply {
    let request: CaptureBody = match strict(body) {
        Ok(request) => request,
        Err(reply) => return reply,
    };
    if let Some(paper) = request.paper {
        // Nothing would be kept of the note, so it is not dropped in silence.
        if request.note.is_some() {
            return bad("A paper is sent without a note");
        }
        return hand_over(shared, &request.url, &request.title, paper);
    }
    let target = match target_of(request.target) {
        Ok(target) => target,
        Err(reply) => return reply,
    };
    let kasten = match vault(shared) {
        Ok(kasten) => kasten,
        Err(reply) => return reply,
    };
    let mut capture = WebCapture {
        url: request.url,
        title: request.title,
        html: request.html,
        text: request.text,
        via: VIA.to_owned(),
        tags: request.tags,
        snapshot_of: None,
        note: request.note.map(|text| OwnWords {
            text,
            written: request.noted,
        }),
    };
    // A page that is already saved is told, not saved again, unless the
    // person chose a snapshot. (A quote added to a page is not a copy.)
    if !matches!(target, Target::Page { .. }) {
        let found =
            crate::crash::caught(|| kasten.captured(&capture.url).map_err(|e| e.to_string()));
        match found {
            Ok(found) if !found.is_empty() && !request.again => {
                return already_saved(&found);
            }
            Ok(found) => capture.snapshot_of = found.first().map(|note| note.path.clone()),
            Err(why) => return Reply::no(StatusCode::INTERNAL_SERVER_ERROR, why),
        }
    }
    let made = crate::crash::caught(|| {
        Ok(kasten.capture_web(
            &Actor::Human,
            &capture,
            &target,
            kasten_core::Instant::now(),
        ))
    });
    let note = match kept_or_why(made) {
        Ok(note) => note,
        Err(reply) => return reply,
    };
    // The site's own pictures come after the page, in the background.
    if let Some(fetch) = shared.pictures.as_ref() {
        let pictures = capture.pictures();
        if !pictures.is_empty() {
            fetch(
                std::sync::Arc::clone(&kasten),
                &note.meta.path,
                &capture.url,
                pictures,
            );
        }
    }
    // A new card may also have made the tag's database.
    let mut paths = vec![note.meta.path.clone()];
    if !matches!(target, Target::Page { .. }) {
        paths.push("tags/capture.yaml".to_owned());
    }
    (shared.changed)(paths);
    Reply::kept(&note, &target)
}
