//! `activity_digest`: what agents did lately, session by session, from the
//! history alone. It changes nothing.

use kasten_core::dates::is_real_day;
use kasten_core::{Error, Instant, Kasten, Result, start_of_day};
use serde_json::{Value, json};

use super::as_json;
use crate::params_parity::ActivityDigestArgs;

const DAY_MS: u64 = 86_400_000;
const HOUR_MS: u64 = 3_600_000;

const SINCE_HELP: &str = "`since` is a span like 24h or 3d, `today`, a day like 2026-10-23, or a time like 2026-10-23T08:00:00Z (a day as it is on this computer)";

pub(crate) fn activity_digest(k: &Kasten, a: ActivityDigestArgs) -> Result<Value> {
    let since = parse_since(a.since.as_deref(), Instant::now().millis)?;
    let digest = k.activity_digest(since)?;
    let mut out = as_json(&digest)?;
    out["sinceTime"] = json!(Instant { millis: since }.rfc3339());
    if digest.sessions.is_empty() {
        out["message"] = json!("No agent changes in this time.");
    }
    Ok(out)
}

/// The window's start in milliseconds since the Unix epoch: the last 24 hours
/// when none is given.
pub(crate) fn parse_since(text: Option<&str>, now: u64) -> Result<u64> {
    let Some(text) = text else {
        return Ok(now.saturating_sub(DAY_MS));
    };
    let text = text.trim();
    let bad = || {
        Error::Invalid(format!(
            "Not a time to look back to: “{text}”. {SINCE_HELP}."
        ))
    };
    let start = |day: &str| Some(start_of_day(day)?.millis);
    if text == "today" {
        return start(&Instant { millis: now }.day()).ok_or_else(bad);
    }
    if let Some((digits, unit)) = text
        .strip_suffix('h')
        .map(|d| (d, HOUR_MS))
        .or_else(|| text.strip_suffix('d').map(|d| (d, DAY_MS)))
    {
        if digits.is_empty() || digits.len() > 5 || !digits.bytes().all(|b| b.is_ascii_digit()) {
            return Err(bad());
        }
        let n: u64 = digits.parse().map_err(|_| bad())?;
        return Ok(now.saturating_sub(n * unit));
    }
    // A time says where it is from: `Z`, or an offset such as `+02:00`.
    let placed = text.ends_with('Z') || matches!(text.as_bytes().get(19), Some(b'+' | b'-'));
    match text.len() {
        10 => start(text),
        20 | 25 if placed && text.as_bytes()[10] == b'T' => text
            .get(..10)
            .filter(|day| is_real_day(day))
            .and_then(|_| kasten_core::policy::parse_time(text)),
        _ => None,
    }
    .ok_or_else(bad)
}

#[cfg(test)]
mod tests {
    use super::*;

    // 2026-10-23T10:30:00Z
    const NOW: u64 = 1_792_751_400_000;

    #[test]
    fn spans_days_and_times_are_read() {
        assert_eq!(parse_since(None, NOW).unwrap(), NOW - DAY_MS);
        assert_eq!(parse_since(Some("3h"), NOW).unwrap(), NOW - 3 * HOUR_MS);
        assert_eq!(parse_since(Some("2d"), NOW).unwrap(), NOW - 2 * DAY_MS);
        assert_eq!(
            Instant {
                millis: parse_since(Some("today"), NOW).unwrap()
            }
            .rfc3339(),
            "2026-10-23T00:00:00Z"
        );
        assert_eq!(
            Instant {
                millis: parse_since(Some("2026-10-23"), NOW).unwrap()
            }
            .rfc3339(),
            "2026-10-23T00:00:00Z"
        );
        assert_eq!(
            Instant {
                millis: parse_since(Some("2000-02-29T08:15:30Z"), NOW).unwrap()
            }
            .rfc3339(),
            "2000-02-29T08:15:30Z"
        );
        assert_eq!(parse_since(Some("0h"), NOW).unwrap(), NOW);
        // A span longer than the vault is old gives the start of time.
        assert_eq!(parse_since(Some("99999d"), NOW).unwrap(), 0);
    }

    #[test]
    fn anything_else_is_refused_with_the_forms_that_work() {
        for bad in [
            "",
            " ",
            "12",
            "h",
            "-5h",
            "5 h",
            "yesterday",
            "2026-13-01",
            "2026-02-30",
            "2026-1-1",
            "2026-10-23T25:00:00Z",
            "2026-10-23 10:00:00Z",
            "2026-10-23T10:00:00",
            "1900-02-29",
            "0000-01-01",
            "2026-10-23x",
        ] {
            let err = parse_since(Some(bad), NOW).unwrap_err().to_string();
            assert!(err.contains("`since` is a span like 24h"), "{bad:?}: {err}");
        }
    }
}
