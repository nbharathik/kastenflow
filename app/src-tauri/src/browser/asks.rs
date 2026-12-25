//! How often one page may ask the window for something: a tab for a link, or a
//! word about a download it was refused. A person's click asks once. A page
//! that asks in a loop would take the window over, so past a few in a short
//! while it is not heard until some of that while has gone by.

use std::collections::VecDeque;
use std::sync::Mutex;
use std::time::{Duration, Instant};

/// The most a page is heard within `SPAN`.
const MOST: usize = 10;
const SPAN: Duration = Duration::from_secs(10);

/// When one web view's pages asked, the oldest first.
#[derive(Default)]
pub struct Asks(Mutex<VecDeque<Instant>>);

impl Asks {
    /// Whether what the page asks at `now` is heard; if so, it counts.
    pub fn heard(&self, now: Instant) -> bool {
        let mut asked = super::held(&self.0);
        while asked
            .front()
            .is_some_and(|then| now.saturating_duration_since(*then) >= SPAN)
        {
            asked.pop_front();
        }
        let heard = asked.len() < MOST;
        if heard {
            asked.push_back(now);
        }
        heard
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_page_that_asks_in_a_loop_is_heard_a_few_times_and_later_again() {
        let asks = Asks::default();
        let start = Instant::now();
        let heard = (0..1000).filter(|_| asks.heard(start)).count();
        assert_eq!(heard, MOST);
        assert!(!asks.heard(start + SPAN - Duration::from_millis(1)));
        // Asking in vain does not make the wait longer.
        assert!(asks.heard(start + SPAN));
    }
}
