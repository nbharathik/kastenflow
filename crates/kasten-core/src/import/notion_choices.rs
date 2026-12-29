//! What a Notion column is by its name and its words: which choices say how
//! far something is, and the order they stand in, as the export lists none.

/// Columns named for one choice of a few, even when they hold numbers
/// (a priority of 1 to 3).
pub(crate) const SELECTS: [&str; 12] = [
    "status",
    "stage",
    "state",
    "type",
    "category",
    "priority",
    "kind",
    "phase",
    "level",
    "progress",
    "created_by",
    "last_edited_by",
];
pub(crate) const MULTIS: [&str; 5] = ["tags", "labels", "topics", "categories", "keywords"];
/// Columns that name people, one or several.
pub(crate) const PEOPLE: [&str; 9] = [
    "person",
    "people",
    "assign",
    "assignee",
    "assignees",
    "assigned_to",
    "owner",
    "attendees",
    "participants",
];
/// Columns whose digits are no amount.
pub(crate) const PHONES: [&str; 7] = [
    "phone",
    "telephone",
    "tel",
    "mobile",
    "cell",
    "fax",
    "phone_number",
];
const STATUS: [&str; 5] = ["status", "stage", "state", "phase", "progress"];

/// How far a word says something is: not begun, under way, waiting, done, dropped.
fn step(option: &str) -> Option<u8> {
    let word = option
        .trim_start_matches(|c: char| !c.is_alphanumeric())
        .trim_end()
        .to_lowercase()
        .replace(['’', '-'], " ");
    let is = |words: &[&str]| words.contains(&word.as_str());
    if is(&[
        "cancelled",
        "canceled",
        "dropped",
        "abandoned",
        "archived",
        "rejected",
        "won t do",
    ]) {
        Some(4)
    } else if is(&[
        "done",
        "complete",
        "completed",
        "finished",
        "shipped",
        "published",
        "closed",
        "read",
        "watched",
        "launched",
        "resolved",
        "paid",
        "sent",
    ]) {
        Some(3)
    } else if is(&[
        "waiting",
        "blocked",
        "on hold",
        "paused",
        "review",
        "in review",
        "testing",
    ]) {
        Some(2)
    } else if is(&[
        "doing",
        "started",
        "active",
        "ongoing",
        "current",
        "working on it",
        "reading",
        "watching",
        "writing",
        "under way",
    ]) || word.starts_with("in ")
    {
        Some(1)
    } else if is(&[
        "todo", "backlog", "idea", "ideas", "inbox", "new", "open", "planned", "someday", "later",
        "next", "next up", "ready", "upcoming", "wishlist",
    ]) || word.starts_with("to ")
        || word.starts_with("not ")
        || word.starts_with("want to ")
    {
        Some(0)
    } else {
        None
    }
}

fn weight(option: &str) -> Option<u8> {
    let word = option
        .trim_start_matches(|c: char| !c.is_alphanumeric())
        .trim_end()
        .to_lowercase();
    match word.as_str() {
        "critical" | "urgent" | "highest" => Some(0),
        "high" => Some(1),
        "medium" | "normal" => Some(2),
        "low" => Some(3),
        "lowest" | "none" => Some(4),
        _ => None,
    }
}

/// The number options begin with: `1`, `P1`, `2 - later`.
fn number(option: &str) -> Option<u64> {
    let rest = option.strip_prefix(['P', 'p']).unwrap_or(option);
    let end = rest
        .find(|c: char| !c.is_ascii_digit())
        .unwrap_or(rest.len());
    rest[..end].parse().ok()
}

/// Whether a column says how far each row is: by its name, or as all its
/// words do.
pub(crate) fn is_status(key: &str, options: &[String]) -> bool {
    let steps: Option<Vec<u8>> = options.iter().map(|o| step(o)).collect();
    STATUS.contains(&key) || steps.is_some_and(|s| s.iter().any(|&n| n < 3) && s.contains(&3))
}

/// The options in an order that makes sense where their words have one, else
/// as the rows have them.
pub(crate) fn in_order(key: &str, mut options: Vec<String>) -> Vec<String> {
    if options.iter().all(|o| number(o).is_some()) {
        options.sort_by_key(|o| number(o));
    } else if options.iter().all(|o| weight(o).is_some()) {
        options.sort_by_key(|o| weight(o));
    } else if is_status(key, &options) {
        // A word of the person's own stands with what is under way.
        options.sort_by_key(|o| step(o).unwrap_or(1));
    }
    options
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn puts_choices_in_order() {
        let order = |key: &str, options: &[&str]| {
            in_order(key, options.iter().map(|o| (*o).to_owned()).collect()).join(", ")
        };
        assert_eq!(
            order("status", &["Reading", "Done", "Draft", "To read"]),
            "To read, Reading, Draft, Done"
        );
        assert_eq!(
            order("where", &["✅ Done", "In progress", "Not started"]),
            "Not started, In progress, ✅ Done"
        );
        assert_eq!(
            order("priority", &["Low", "High", "Medium"]),
            "High, Medium, Low"
        );
        assert_eq!(order("p", &["P10", "P2", "P1"]), "P1, P2, P10");
        assert_eq!(order("colour", &["red", "blue"]), "red, blue");
        assert!(!is_status("colour", &["red".into()]));
        assert!(!is_status("list", &["New".into(), "Open".into()]));
    }
}
