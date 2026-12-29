//! Where the person's computer is, told to the core, which keeps no time
//! zones itself: the day a note is made on is theirs, not UTC's.

use jiff::Timestamp;
use jiff::tz::TimeZone;

/// How many seconds east of UTC this computer's clock stands at a moment,
/// given in seconds since the Unix epoch.
fn here(at: i64) -> i32 {
    Timestamp::from_second(at).map_or(0, |at| TimeZone::system().to_offset(at).seconds())
}

/// Has the core write stamps and tell days in this computer's own zone, and
/// follow it when the computer travels.
pub fn use_local_zone() {
    kasten_core::use_zone(here);
}
