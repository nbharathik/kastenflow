//! Why a run failed, in a sentence that can be kept in the history and shown:
//! without a key, a token, an address's secrets or a folder of the person's.

use crate::chat::cli::items::{Problem, classify};

const MOST: usize = 300;

/// Whether a word is a key or a token: how the known ones begin, or a long run
/// of letters and digits together that no word of a language is.
fn secret(word: &str) -> bool {
    let lower = word.to_ascii_lowercase();
    let starts = [
        "sk-",
        "sk_",
        "eyj",
        "ghp_",
        "gho_",
        "github_pat_",
        "aiza",
        "akia",
        "xox",
    ];
    let long = word.len() >= 24
        && word.chars().any(|c| c.is_ascii_digit())
        && word.chars().any(|c| c.is_ascii_alphabetic());
    starts.iter().any(|s| lower.starts_with(s)) || long
}

/// Whether a word is a place on the computer.
fn path(word: &str) -> bool {
    let drive = word.as_bytes().get(1) == Some(&b':') && word[2..].starts_with(['\\', '/']);
    drive
        || word.contains('\\')
        || word.starts_with("~/")
        || (word.starts_with('/') && word.len() > 1 && word[1..].contains('/'))
        || word.contains("=/")
}

/// The host of an address, without its path, its name and its password.
fn host(word: &str) -> Option<String> {
    let (_, rest) = word.split_once("://")?;
    let place = rest.split(['/', '?', '#']).next().unwrap_or_default();
    Some(place.rsplit('@').next().unwrap_or_default().to_owned())
}

/// `text` in one line, cut, with what is private left out.
pub fn clean(text: &str) -> String {
    let mut out = String::new();
    // Only the start is looked at, so a program cannot make this slow.
    let head: String = text.chars().take(8 * MOST).collect();
    for word in head.split_whitespace() {
        let bare = word.trim_matches(|c: char| "\"'`()[]{}<>,;.“”".contains(c));
        let shown = match host(bare) {
            Some(host) => host,
            None if path(bare) || secret(bare) || bare.contains('@') => "…".to_owned(),
            // `key=value` and `Bearer:value`: the value alone is looked at too.
            None if bare.split(['=', ':']).any(secret) => "…".to_owned(),
            None => word.to_owned(),
        };
        if shown == "…" && out.ends_with('…') {
            continue;
        }
        if !out.is_empty() {
            out.push(' ');
        }
        out.push_str(&shown);
    }
    match out.char_indices().nth(MOST) {
        Some((at, _)) => format!("{}…", &out[..at]),
        None => out,
    }
}

/// Why the program `label` gave no answer, from its own words, with what to do
/// about it where that is known.
pub fn failure(label: &str, said: &str, sign_in: &str) -> String {
    let lower = said.to_ascii_lowercase();
    if ["unknown option", "unexpected argument", "invalid choice"]
        .iter()
        .any(|w| lower.contains(w))
    {
        return format!(
            "{label} on this computer does not know an option KastenFlow needs to keep it from your files. Update {label}, then try again."
        );
    }
    let words = clean(said);
    let words = words.trim_end_matches('.');
    match (words.is_empty(), classify(None, said)) {
        (_, Problem::SignIn) => format!("{label} is not signed in. {sign_in}"),
        (true, _) => format!("{label} stopped without saying why."),
        (_, Problem::Limit | Problem::Credit | Problem::Busy | Problem::TooLong) => {
            format!("{label} could not go on: {words}.")
        }
        (_, Problem::Other) => format!("{label} stopped: {words}."),
    }
}
