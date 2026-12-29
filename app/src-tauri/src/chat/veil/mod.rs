//! The one way out: every text the app itself sends to a model, an embedding
//! service or a coding agent passes here, so what a person hid from AI stays
//! on this computer. `ask` is the only caller of `Model::reply` in the chat,
//! `Sendable` the only text an agent's program or an embedding service takes,
//! and `chips` looks at everything attached before any of it is read. The
//! guard test (tests/veil_guard.rs) fails when something goes round them.
//!
//! A model reads "hidden page 3" where a link to a hidden page was. What it
//! answers is shown to the person with the link back in place (`shown`); the
//! thread keeps the words as the model wrote them.

mod chips;
mod history;
mod leaves;
mod names;
mod parts;

use std::sync::Arc;
use std::sync::atomic::AtomicBool;

use kasten_core::Kasten;
use kasten_core::board::BoardView;
use kasten_core::veil::Veil;

use super::errors::FailKind;
use super::model::{Call, Failure, Message, Model, Reply};

pub(crate) use chips::{
    Withheld, hides_chip, hides_file, hides_page, not_sent_part, refuse_text, refused, told,
    withheld,
};
pub(crate) use history::{forget, hidden_in, outgoing, stale_numbers, touched};
pub(crate) use names::{Shown, shown, shown_in, unnumbered};
pub(crate) use parts::pages_in;

/// What stands in the place of something that was attached and is hidden.
pub(crate) const NOT_SENT: &str = "Hidden from AI, so it was not sent.";

/// Text without what is hidden, ready to leave this computer. Only this
/// module makes one.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Sendable(String);

impl Sendable {
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

/// `texts` for an embedding service.
pub(crate) fn sendable(kasten: &Kasten, texts: &[String]) -> Vec<Sendable> {
    let veil = kasten.veil();
    texts
        .iter()
        .map(|text| Sendable(veil.clean_text(text, false)))
        .collect()
}

/// `messages` as the one text a coding agent's program is sent. That program
/// asks for pages through a server of its own, which numbers hidden pages
/// itself: the numbers of this process would mean other pages there.
pub(crate) fn for_agent(kasten: &Kasten, messages: &[Message]) -> Sendable {
    let sent = outgoing(&kasten.veil(), messages);
    let words: Vec<&str> = sent.iter().filter_map(Message::user_text).collect();
    Sendable(unnumbered(&words.join("\n\n")))
}

/// Asks `model`, with what is hidden now taken out of the conversation. The
/// answer's text comes to `text` as the person reads it.
#[allow(clippy::result_large_err)] // the error is what `Model::reply` gives
pub(crate) async fn ask(
    model: &impl Model,
    kasten: &Arc<Kasten>,
    call: &Call<'_>,
    text: &(dyn Fn(&str) + Sync),
    cancel: &AtomicBool,
) -> Result<Reply, Failure> {
    let veil = look(kasten).await?;
    let (cleaned, instructions);
    let (messages, system) = if veil.is_empty() {
        (call.messages, call.system)
    } else {
        cleaned = outgoing(&veil, call.messages);
        // The person's skills are in it, and they may name a hidden page.
        instructions = veil.clean_text(call.system, false);
        (cleaned.as_slice(), instructions.as_str())
    };
    let shown = Shown::new(&veil, text);
    let reply = model
        .reply(
            &Call {
                messages,
                system,
                ..*call
            },
            &|piece| shown.push(piece),
            cancel,
        )
        .await;
    shown.flush();
    reply
}

/// The most pages kept of what one tool told a model.
const MOST_SEEN: usize = 100;

/// The pages and files a tool's answer (`text`) told a model about, for the person to look up.
pub(crate) fn seen(text: &str) -> Vec<String> {
    let mut found = Vec::new();
    leaves::pages(text, &mut found);
    found.retain(|path| !path.contains("://"));
    found.truncate(MOST_SEEN);
    found
}

/// What is hidden now. Reads the vault, so not on the async thread; when it
/// cannot be known, nothing is sent.
#[allow(clippy::result_large_err)] // as `ask`, which passes it on
pub(crate) async fn look(kasten: &Arc<Kasten>) -> Result<Arc<Veil>, Failure> {
    let kasten = Arc::clone(kasten);
    tokio::task::spawn_blocking(move || kasten.veil())
        .await
        .map_err(|_| Failure {
            message: "KastenFlow could not tell what is hidden from AI, so nothing was sent"
                .to_owned(),
            detail: None,
            partial: None,
            kind: FailKind::Other,
        })
}

/// A board without the cards of hidden pages and files, and their arrows.
pub(crate) fn board_shown(veil: &Veil, mut view: BoardView) -> BoardView {
    if veil.is_empty() {
        return view;
    }
    let gone: Vec<String> = view
        .nodes
        .iter()
        .filter(|n| n.file.as_deref().is_some_and(|file| hides_file(veil, file)))
        .map(|n| n.id.clone())
        .collect();
    view.nodes.retain(|n| !gone.contains(&n.id));
    view.edges
        .retain(|e| !gone.contains(&e.from) && !gone.contains(&e.to));
    view
}
