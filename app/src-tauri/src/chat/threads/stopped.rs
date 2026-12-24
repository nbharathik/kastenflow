//! A message sent after Stop while the stopped turn is still ending. A tool at
//! work is let finish, so a change is never cut in half, and that can take a
//! while. Queued for that turn, the message would be dropped with whatever else
//! waited for it; so it waits here until the turn is over, and then starts one
//! of its own.

use std::sync::atomic::Ordering;
use std::time::Duration;

use super::Chats;

/// How often to look whether the stopped turn is over.
const LOOK: Duration = Duration::from_millis(50);

/// What is said of a message that Stop caught before it was sent.
pub const STOPPED_FIRST: &str = "Stopped before it was sent. Send it again when you like.";

impl Chats {
    /// How many times Stop was pressed on the turn of `chat` that was stopped
    /// and has not ended yet; none when no turn is ending.
    fn ending(&self, chat: &str) -> Option<u32> {
        let inner = self.lock();
        let running = inner.running.get(chat)?;
        running
            .cancel
            .load(Ordering::SeqCst)
            .then_some(running.stops)
    }

    /// Waits until no stopped turn of `chat` is still ending. Stop pressed
    /// again meanwhile is meant for the message that waits: it is not sent.
    pub async fn stopped_turn_over(&self, chat: &str) -> Result<(), String> {
        let Some(pressed) = self.ending(chat) else {
            return Ok(());
        };
        while let Some(now) = self.ending(chat) {
            if now != pressed {
                return Err(STOPPED_FIRST.to_owned());
            }
            tokio::time::sleep(LOOK).await;
        }
        Ok(())
    }
}
