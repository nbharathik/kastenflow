//! How much work one look at a feed may be. Anyone may write a feed, and a few
//! kilobytes of repeating events can ask for hours of counting.

use std::cell::Cell;

/// The steps all the series of a feed may take together in one look at it: a
/// real feed needs a small part of them, and one made to be slow ends here.
const MAX_STEPS: u64 = 60_000_000;

/// What is left of the steps for one look at a feed.
pub struct Budget {
    left: Cell<u64>,
}

impl Budget {
    pub fn new() -> Budget {
        Budget {
            left: Cell::new(MAX_STEPS),
        }
    }

    /// Takes `steps` of what is left; false when there is not enough.
    pub fn spend(&self, steps: usize) -> bool {
        let left = self.left.get().saturating_sub(steps as u64);
        self.left.set(left);
        left > 0
    }

    /// Whether it ran out, so something may be missing.
    pub fn is_spent(&self) -> bool {
        self.left.get() == 0
    }
}
