//! A turn answered by an agent CLI (chat/cli) instead of a model the app asks:
//! the thread, its session and its stop flag are the chat's own, the CLI
//! does the work in a child process, and what it does arrives as the same
//! events. The CLI keeps its own conversation; this keeps the thread's
//! messages (the person's words and the answer's text) so the thread is
//! saved, listed and searched like any other.

use std::path::PathBuf;
use std::sync::Arc;

use kasten_core::{Instant, Kasten};

use super::cli_run::{Job, failed, run_blocking};
use super::launch::{Guard, hidden_event, queued_event};
use super::send::{Work, compose, left_out, may_go};
use super::{AdoptReason, Chats, Kept, Settled, day, repair};
use crate::chat::attach::Resolved;
use crate::chat::cli::drive::Limits;
use crate::chat::cli::resolve::Found;
use crate::chat::cli::{Agent, Hub, prefs};
use crate::chat::context::TextAttachment;
use crate::chat::event::{ChatEvent, EventKind, Events};
use crate::chat::model::{Message, Reply, Stop};
use crate::chat::prompt;
use crate::chat::turn::Ending;
use crate::chat::{ChatRequest, ChatTurn, WriteMode};

/// What a CLI turn needs besides the thread.
#[derive(Clone)]
pub struct Setup {
    pub agent: Agent,
    pub program: Found,
    /// The person's model and extra arguments for it.
    pub prefs: prefs::AgentPrefs,
    /// This program, which the CLI starts as KastenFlow's MCP server.
    pub exe: PathBuf,
    /// The app's cache folder for the agents' settings (never the vault).
    pub cache: PathBuf,
    pub hub: Arc<Hub>,
    pub limits: Limits,
}

/// The pages and files the chips of a message name.
fn named(request: &ChatRequest) -> Vec<String> {
    let passages = request.context.iter().filter_map(|c| c.selection.as_ref());
    let passages = passages.map(|s| s.source.path.clone());
    let refs = request.context.iter().flat_map(|c| c.refs.iter().cloned());
    refs.chain(passages).collect()
}

/// A coding agent reads text only: the pictures are left out of what it is sent, and each is named in the message as one that was
/// not sent, so the agent does not answer as if it had seen it.
fn text_only(mut resolved: Resolved) -> Resolved {
    for image in std::mem::take(&mut resolved.images) {
        resolved.texts.push(TextAttachment {
            name: image.name,
            text: "(This picture was not sent: a coding agent reads text only.)".to_owned(),
        });
    }
    resolved
}

/// Starts a turn of `request` answered by the CLI `setup` names; its ids at
/// once, and the work for the caller to spawn. A thread that is working takes
/// the message as a queued one, and the turn goes on with it when it ends.
pub fn send_cli(
    chats: &Chats,
    kasten: Arc<Kasten>,
    events: Arc<dyn Events>,
    request: ChatRequest,
    setup: Setup,
) -> Result<(ChatTurn, Work), String> {
    let chat = request.chat.trim().to_owned();
    if chat.is_empty() {
        return Err("A chat needs an id".to_owned());
    }
    if request.text.trim().is_empty()
        && request.context.is_empty()
        && request.attachments.is_empty()
    {
        return Err("There is nothing to send".to_owned());
    }
    if request.attachments.len() > super::send::MAX_ATTACHMENTS {
        return Err(format!(
            "A message carries at most {} attachments",
            super::send::MAX_ATTACHMENTS
        ));
    }
    if !kasten.has_history() {
        return Err("This vault keeps no history, so the chat's changes could not be undone. Turn on history in Settings first.".to_owned());
    }
    may_go(&kasten, &request)?;
    // Text the person attached goes with the message; pictures are not sent to the CLI, and the message says so.
    let attached = match chats.files() {
        Some(files) => text_only(files.resolve(&request.attachments)),
        None => Resolved {
            texts: request
                .attachments
                .iter()
                .map(|a| TextAttachment {
                    name: a.name.clone(),
                    text: "(This attachment could not be read: attachments are not available.)"
                        .to_owned(),
                })
                .collect(),
            images: Vec::new(),
        },
    };
    // A chat that cannot be brought back is never replaced by an empty one: only a chat with no file is new.
    if let Err(why) = chats.adopt(&chat, &kasten)
        && why.reason != AdoptReason::Missing
    {
        return Err(why.to_string());
    }
    let events = chats.feed(&chat, events);
    let today = day(request.date.as_deref());
    let mut ready = None;
    if chats.running(&chat)
        && let Some(session) = chats.session_of(&chat)
    {
        let message = compose(&kasten, &session, &request, &attached);
        let queued = super::Queued {
            text: request.text.clone(),
            message,
        };
        let ids: Vec<String> = request.attachments.iter().map(|a| a.id.clone()).collect();
        chats.refer_to(&chat, &ids);
        match chats.enqueue(&chat, queued) {
            Ok(waiting) => {
                queued_event(events.as_ref(), &chat, &waiting.turn, &request.text, false);
                hidden_event(
                    events.as_ref(),
                    &chat,
                    &waiting.turn,
                    &left_out(&kasten, &request),
                );
                let answer = ChatTurn {
                    chat,
                    session: waiting.session,
                    turn: waiting.turn,
                    queued: true,
                };
                return Ok((answer, Box::pin(async {})));
            }
            Err(queued) => ready = Some(queued.message),
        }
    }
    let attached_now = named(&request);
    let blocks = request.blocks;
    let begun = chats.begin_on(&chat, Instant::now(), &today, Some(blocks), |day| {
        prompt::system(&kasten, day, blocks)
    })?;
    let ids: Vec<String> = request.attachments.iter().map(|a| a.id.clone()).collect();
    chats.started(&chat, &request, &ids);
    let answer = ChatTurn {
        chat: chat.clone(),
        session: begun.session.id.clone(),
        turn: begun.turn.clone(),
        queued: false,
    };
    let guard = Guard {
        chats: chats.clone(),
        events: Arc::clone(&events),
        chat: chat.clone(),
        turn: begun.turn.clone(),
        armed: true,
        before: None,
    };
    let chats = chats.clone();
    let look = request.writes == WriteMode::Look;
    let work = async move {
        let mut guard = guard;
        let mut messages = begun.messages;
        repair(&mut messages);
        let before = messages.len();
        let (message, hidden) = match ready {
            Some(message) => (message, Vec::new()),
            None => {
                let (reader, session) = (Arc::clone(&kasten), begun.session.clone());
                tokio::task::spawn_blocking(move || {
                    let message = compose(&reader, &session, &request, &attached);
                    (message, left_out(&reader, &request))
                })
                .await
                .unwrap_or_else(|err| {
                    let said = format!("(The attached context could not be read: {err})");
                    (Message::User(said), Vec::new())
                })
            }
        };
        hidden_event(events.as_ref(), &chat, &begun.turn, &hidden);
        let mut said = vec![message.clone()];
        messages.push(message);
        // Kept before the agent is asked, as a model's turn is.
        guard.before = Some(before);
        chats.checkpoint(&chat, &begun.turn, &messages, &begun.plan);
        let kept = |messages: &[Message], unanswered: bool| Kept {
            session: &begun.session,
            messages: messages.to_vec(),
            plan: begun.plan.clone(),
            unanswered,
        };
        let Some(_place) = chats
            .take_place(events.as_ref(), &chat, &begun.turn, &begun.cancel)
            .await
        else {
            let _ = chats.settle(
                &chat,
                &begun.turn,
                Some(kept(&messages, true)),
                &Ending::Done { stopped: true },
            );
            guard.armed = false;
            let mut event = ChatEvent::new(&chat, &begun.turn, EventKind::Done);
            event.stopped = Some(true);
            events.emit(event);
            chats.persist(&chat);
            return;
        };
        let ending = loop {
            let job = Job {
                setup: setup.clone(),
                kasten: Arc::clone(&kasten),
                events: Arc::clone(&events),
                chat: chat.clone(),
                turn: begun.turn.clone(),
                session: begun.session.id.clone(),
                cancel: Arc::clone(&begun.cancel),
                said: said.clone(),
                before: messages[..messages.len() - said.len()].to_vec(),
                screen: chats.screen(&chat),
                attached: attached_now.clone(),
                look,
                blocks,
            };
            let outcome = tokio::task::spawn_blocking(move || run_blocking(job))
                .await
                .unwrap_or_else(|err| failed(format!("The agent stopped unexpectedly: {err}")));
            if let Some(used) = outcome.used {
                let mut event = ChatEvent::new(&chat, &begun.turn, EventKind::Used);
                event.used = Some(chats.add_used(&chat, used));
                events.emit(event);
            }
            let answered = !outcome.text.trim().is_empty();
            if answered {
                messages.push(Message::Assistant(Reply {
                    text: outcome.text.clone(),
                    calls: Vec::new(),
                    stop: Stop::End,
                    blocks: None,
                    items: None,
                }));
            }
            // Nothing came back: the message leaves no trace, so it can be sent again.
            let unanswered = !answered
                && matches!(outcome.ending, Ending::Error { .. })
                && messages.len() == before + 1;
            match chats.settle(
                &chat,
                &begun.turn,
                Some(kept(&messages, unanswered)),
                &outcome.ending,
            ) {
                Settled::Over => break outcome.ending,
                Settled::More(waiting) => {
                    said.clear();
                    for queued in waiting {
                        queued_event(events.as_ref(), &chat, &begun.turn, &queued.text, true);
                        said.push(queued.message.clone());
                        messages.push(queued.message);
                    }
                    chats.checkpoint(&chat, &begun.turn, &messages, &begun.plan);
                }
            }
        };
        guard.armed = false;
        let mut event = ChatEvent::new(&chat, &begun.turn, EventKind::Done);
        match ending {
            Ending::Done { stopped } => event.stopped = Some(stopped),
            Ending::Error {
                message,
                detail,
                kind,
            } => {
                event.error_detail = detail;
                event.kind = EventKind::Error;
                event.error = Some(message);
                event.error_kind = Some(kind);
            }
            Ending::Paused { reason, detail } => {
                event.kind = EventKind::Paused;
                event.reason = Some(reason);
                event.detail = Some(detail);
            }
        }
        events.emit(event);
        chats.persist(&chat);
    };
    Ok((answer, Box::pin(work)))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::chat::model::Image;

    #[test]
    fn a_picture_is_not_sent_to_a_coding_agent_and_the_message_says_which() {
        let picture = Image {
            id: "a".repeat(64),
            name: "sketch.png".to_owned(),
            mime: "image/png".to_owned(),
            data: "AAAA".to_owned(),
        };
        let note = TextAttachment {
            name: "notes.txt".to_owned(),
            text: "words".to_owned(),
        };
        let told = text_only(Resolved {
            texts: vec![note],
            images: vec![picture],
        });
        assert!(told.images.is_empty());
        assert_eq!(told.texts.len(), 2);
        assert_eq!(told.texts[0].text, "words");
        assert_eq!(told.texts[1].name, "sketch.png");
        assert!(told.texts[1].text.contains("not sent"));
    }
}
