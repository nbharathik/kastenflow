//! Keeping a turn within the model's window: how much the next request comes
//! to, and what is left out or summarised (compact.rs) when that is too much.

use super::Turn;
use crate::chat::EventKind;
use crate::chat::compact;
use crate::chat::context::fence_tags;
use crate::chat::model::{Call, Message, Model, Stop};
use crate::chat::plan::PlanItem;
use crate::chat::toolbox;
use crate::chat::veil;

impl Turn<'_> {
    /// One extra request that writes the record of the older rounds.
    async fn summarise(&self, model: &impl Model, record: &str) -> Result<String, String> {
        let thread = [Message::User(format!(
            "Write the record of this earlier work.\n\n<record>\n{}\n</record>",
            fence_tags(record, &["record"])
        ))];
        let call = Call {
            system: compact::SUMMARY_SYSTEM,
            messages: &thread,
            tools: &[],
        };
        let reply = veil::ask(model, self.kasten, &call, &|_| {}, self.cancel).await;
        self.count(model);
        let reply = reply.map_err(|f| f.message)?;
        match reply.stop {
            Stop::End | Stop::Length if !reply.text.trim().is_empty() => Ok(reply.text),
            _ => Err("The model wrote no summary".to_owned()),
        }
    }

    /// Tokens the next request comes to, about.
    pub(super) fn size(&self, model: &impl Model, thread: &[Message]) -> usize {
        if model.takes_tools() {
            let tools: usize = self.tools.sent().iter().map(toolbox::weight).sum();
            compact::estimate(self.system, thread) + tools
        } else {
            compact::estimate(self.plain_system, thread)
        }
    }

    /// Keeps the history within the window: old results are left out first,
    /// and if that is not enough the older rounds are summarised.
    pub(super) async fn make_room(
        &self,
        model: &impl Model,
        messages: &mut Vec<Message>,
        plan: &[PlanItem],
        room: &mut compact::State,
    ) {
        let window = compact::usable(self.window);
        let keep = compact::rounds_kept(self.window);
        let size = |thread: &[Message]| self.size(model, thread);
        if size(messages) * 100 < window * compact::ELIDE_AT {
            return;
        }
        if compact::elide_stale(messages, keep) > 0 {
            self.checkpoint(messages, plan);
        }
        if size(messages) * 100 < window * compact::SUMMARISE_AT
            || !room.may_summarise(messages.len())
        {
            return;
        }
        let Some(cut) = compact::tail_start(messages, keep).filter(|cut| *cut > 2) else {
            return;
        };
        room.tried(messages.len());
        let record = compact::transcript(messages, cut, window);
        let Ok(summary) = self.summarise(model, &record).await else {
            return;
        };
        let staged = self
            .changes
            .map(|c| compact::staged_lines(&c.lock().unwrap_or_else(|p| p.into_inner())))
            .unwrap_or_default();
        let left_out = compact::attachments_in(&messages[1..cut]);
        let summary = match veil::pages_in(&messages[1..cut]) {
            Some(pages) => format!("{}\n\n{pages}", summary.trim()),
            None => summary,
        };
        let message = compact::summary_message(&summary, plan, &staged, &left_out);
        compact::replace_older(messages, cut, message);
        room.tried(messages.len());
        self.checkpoint(messages, plan);
        self.emit(EventKind::Notice, |e| {
            e.text = Some("Earlier steps were summarised to make room.".to_owned());
            e.code = Some("summary".to_owned());
        });
    }
}
