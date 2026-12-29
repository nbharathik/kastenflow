//! What the model over HTTP waits with and reads with: a wait that looks at
//! the stop flag several times a second and gives up after a long silence,
//! and the decoder of whichever provider's stream is being read.

use std::future::Future;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use super::errors::{FailKind, StreamError};
use super::http::{IDLE, Kind};
use super::local::ollama;
use super::model::{Failure, Reply, Used};
use super::sse::{SseEvent, SseParser};
use super::{anthropic, openai, responses};

/// How often a wait looks at the stop flag.
const TICK: Duration = Duration::from_millis(200);

pub(super) enum Decoder {
    Anthropic(anthropic::Stream),
    OpenAi(openai::Stream),
    Responses(responses::Stream),
    /// Ollama's own chat.
    Ollama(ollama::Stream),
}

impl Decoder {
    pub(super) fn of(kind: Kind) -> Decoder {
        match kind {
            Kind::Anthropic => Decoder::Anthropic(anthropic::Stream::default()),
            Kind::OpenAi => Decoder::OpenAi(openai::Stream::default()),
            Kind::ChatGpt => Decoder::Responses(responses::Stream::default()),
        }
    }

    pub(super) fn event(&mut self, event: &SseEvent) -> Result<Option<String>, String> {
        match self {
            Decoder::Anthropic(s) => s.event(event),
            Decoder::OpenAi(s) => s.event(event),
            Decoder::Responses(s) => s.event(event),
            Decoder::Ollama(s) => s.event(event),
        }
    }

    pub(super) fn ended(&self) -> bool {
        match self {
            Decoder::Anthropic(s) => s.ended(),
            Decoder::OpenAi(s) => s.ended(),
            Decoder::Responses(s) => s.ended(),
            Decoder::Ollama(s) => s.ended(),
        }
    }

    /// Whether a tool call has come whole. A stream that breaks before that
    /// can be asked for again; after it, the model has decided something and
    /// the break is reported.
    pub(super) fn call_done(&self) -> bool {
        match self {
            Decoder::Anthropic(s) => s.call_done(),
            Decoder::OpenAi(s) => s.call_done(),
            Decoder::Responses(s) => s.call_done(),
            Decoder::Ollama(s) => s.call_done(),
        }
    }

    /// What the error that ended the stream meant, if it said.
    pub(super) fn stream_error(&self) -> Option<StreamError> {
        match self {
            Decoder::Anthropic(s) => s.error(),
            Decoder::OpenAi(s) => s.error(),
            Decoder::Responses(s) => s.error(),
            Decoder::Ollama(s) => s.error(),
        }
    }

    /// What the request took, if the provider said.
    pub(super) fn used(&self) -> Option<Used> {
        match self {
            Decoder::Anthropic(s) => s.used(),
            Decoder::OpenAi(s) => s.used(),
            Decoder::Responses(s) => s.used(),
            Decoder::Ollama(s) => s.used(),
        }
    }

    pub(super) fn complete(&self) -> bool {
        match self {
            Decoder::Anthropic(s) => s.complete(),
            Decoder::OpenAi(s) => s.complete(),
            Decoder::Responses(s) => s.complete(),
            Decoder::Ollama(s) => s.complete(),
        }
    }

    pub(super) fn reply(self, cancelled: bool) -> Reply {
        match self {
            Decoder::Anthropic(s) => s.reply(cancelled),
            Decoder::OpenAi(s) => s.reply(cancelled),
            Decoder::Responses(s) => s.reply(cancelled),
            Decoder::Ollama(s) => s.reply(cancelled),
        }
    }

    /// A failure that keeps the text said so far.
    pub(super) fn failed(self, message: String, kind: FailKind) -> Failure {
        let partial = self.reply(true);
        Failure {
            message,
            detail: None,
            partial: (!partial.text.trim().is_empty()).then_some(partial),
            kind,
        }
    }
}

/// What cuts the bytes of an answer into its events.
pub(super) enum Pieces {
    Events(SseParser),
    /// Ollama's own chat: a JSON object to a line.
    Lines(ollama::Lines),
}

impl Pieces {
    pub(super) fn push(&mut self, bytes: &[u8]) -> Vec<SseEvent> {
        match self {
            Pieces::Events(p) => p.push(bytes),
            Pieces::Lines(p) => p.push(bytes),
        }
    }

    pub(super) fn finish(&mut self) -> Vec<SseEvent> {
        match self {
            Pieces::Events(p) => p.finish(),
            Pieces::Lines(p) => p.finish(),
        }
    }

    pub(super) fn overflowed(&self) -> bool {
        match self {
            Pieces::Events(p) => p.overflowed(),
            Pieces::Lines(p) => p.overflowed(),
        }
    }
}

pub(super) enum Waited<T> {
    Done(T),
    Cancelled,
    TimedOut,
}

/// Awaits `future` unless the person stops the turn or nothing happens
/// for `IDLE`.
pub(super) async fn wait<F: Future>(future: F, cancel: &AtomicBool) -> Waited<F::Output> {
    let mut future = std::pin::pin!(future);
    let mut quiet = Duration::ZERO;
    loop {
        if cancel.load(Ordering::SeqCst) {
            return Waited::Cancelled;
        }
        match tokio::time::timeout(TICK, future.as_mut()).await {
            Ok(output) => return Waited::Done(output),
            Err(_) => {
                quiet += TICK;
                if quiet >= IDLE {
                    return Waited::TimedOut;
                }
            }
        }
    }
}
