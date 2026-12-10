//! A turn's open questions: passing on what the person answered, and refusing
//! what nobody answered in time. Both say whether a line was sent to the
//! program, because that is a sign of life on this side: the program has been
//! told something and its quiet clock starts over.

use super::claude;
use super::drive::Run;
use super::process::Transport;
use crate::chat::event::ApprovalState;

impl Run<'_> {
    /// Passes on the answers the person gave to the open questions, and the
    /// refusals made without asking. Whether any line was sent.
    pub(super) fn answers(&mut self, t: &mut dyn Transport) -> bool {
        let mut sent = false;
        for line in std::mem::take(&mut self.outbox) {
            let _ = t.send_line(&line);
            sent = true;
        }
        let chat = self.d.chat;
        let mut at = 0;
        while at < self.asks.len() {
            let id = self.asks[at].ask.request_id.clone();
            let Some(answer) = self.d.approvals.take(chat, &id) else {
                at += 1;
                continue;
            };
            let open = self.asks.remove(at);
            let line = if answer.allow {
                claude::allow_line(&id, &open.ask.input)
            } else {
                claude::deny_line(
                    &id,
                    answer
                        .message
                        .as_deref()
                        .unwrap_or("The user did not allow this in KastenFlow."),
                )
            };
            let state = if answer.allow {
                ApprovalState::Allowed
            } else {
                ApprovalState::Denied
            };
            self.card(&open.ask, state);
            let _ = t.send_line(&line);
            sent = true;
        }
        sent
    }

    /// Refuses the questions nobody answered in time. Whether any line was sent.
    pub(super) fn expire(&mut self, t: &mut dyn Transport) -> bool {
        let late: Vec<String> = self
            .asks
            .iter()
            .filter(|a| a.since.elapsed() >= self.d.limits.ask)
            .map(|a| a.ask.request_id.clone())
            .collect();
        for id in late {
            self.d.approvals.answer(
                self.d.chat,
                &id,
                false,
                Some("Nobody answered in KastenFlow in time, so this was refused.".to_owned()),
            );
        }
        self.answers(t)
    }
}
