//! `get_journal` with `happened`: what was written, changed and ticked between
//! two days, from the vault's history and files, as the reviews in the app
//! show it. Said in few words: lists are capped, and what is empty is left out.

use kasten_core::dates::is_real_day;
use kasten_core::{Error, Kasten, Result, journal_path_in, project_journal_of};
use serde_json::{Map, Value, json};

use super::part::without_empty;
use super::{as_json, today};
use crate::params::JournalArgs;

/// The most entries of one list; `more` says how many were left out.
const LISTED: usize = 40;

const HELP: &str = "`happened` is `day`, `week`, `review` (since the project's last review) or a first day like 2026-10-23";

const NO_HISTORY: &str =
    "This vault keeps no history: ticked to-dos and who changed what are not known.";

/// What happened, when the call asks for it with `happened`; none when it asks for the day's page.
pub(super) fn asked(k: &Kasten, a: &JournalArgs) -> Option<Result<Value>> {
    let since = a.happened.as_deref().map(str::trim)?;
    (!since.is_empty()).then(|| happened(k, since, a))
}

fn happened(k: &Kasten, since: &str, a: &JournalArgs) -> Result<Value> {
    let date = a.date.clone().unwrap_or_else(today);
    let project = a.project.as_deref().filter(|p| !p.trim().is_empty());
    // Refuses a wrong day or project in the words of the journal, and turns a title into its folder.
    let path = journal_path_in(k.vault(), project, &date)?;
    let folder = project_journal_of(&path).map(|(folder, _)| folder);
    // The day alone: a date may be given with a time.
    let last = path
        .rsplit('/')
        .next()
        .and_then(|file| file.strip_suffix(".md"))
        .unwrap_or(&date);
    let since = first(since, last)?;
    let to = a.date.is_some().then_some(last);
    let found = as_json(k.happened(&since, to, folder)?)?;
    Ok(told(&found))
}

/// The word or the first day as the core takes it.
fn first(since: &str, last: &str) -> Result<String> {
    let since = since.to_lowercase();
    if matches!(since.as_str(), "day" | "week" | "review") {
        return Ok(since);
    }
    if !is_real_day(&since) {
        return Err(Error::Invalid(format!(
            "Not a time to look back over: “{since}”. {HELP}."
        )));
    }
    if since.as_str() > last {
        return Err(Error::Invalid(format!(
            "The first day, {since}, is after the last, {last}: `happened` is the first day and `date` the last."
        )));
    }
    Ok(since)
}

/// The answer for an agent, from what the core found.
fn told(found: &Value) -> Value {
    let mut more = Map::new();
    let mut out = json!({
        "from": found["from"],
        "to": found["to"],
        "project": found["project"],
        "written": capped(found, "written", &mut more, page),
        "changed": capped(found, "changed", &mut more, page),
        "journal": capped(found, "journal", &mut more, page),
        "done": capped(found, "done", &mut more, todo),
        "projects": capped(found, "projects", &mut more, project),
        "agents": capped(found, "agents", &mut more, agent),
        "begun": capped(found, "begun", &mut more, page),
        "trashed": count(&found["trashed"]),
    });
    // Pages begun and left may be older than these days, so they alone are not something that happened.
    let quiet = [
        "written", "changed", "journal", "done", "projects", "agents",
    ]
    .iter()
    .all(|list| out[*list].as_array().is_none_or(Vec::is_empty))
        && out["trashed"].is_null();
    if quiet {
        out["message"] = json!("Nothing happened in these days.");
    }
    if found["history"] == json!(false) {
        out["history"] = json!(NO_HISTORY);
    }
    out["more"] = Value::Object(more);
    without_empty(out)
}

/// The first entries of a list, each as `say` puts it, and in `more` how many follow.
fn capped(
    found: &Value,
    list: &str,
    more: &mut Map<String, Value>,
    say: fn(&Value) -> Value,
) -> Vec<Value> {
    let all = found[list].as_array().map_or(&[][..], Vec::as_slice);
    if all.len() > LISTED {
        more.insert(list.to_owned(), json!(all.len() - LISTED));
    }
    all.iter()
        .take(LISTED)
        .map(|entry| without_empty(say(entry)))
        .collect()
}

/// A number worth saying: not zero.
fn count(n: &Value) -> Option<u64> {
    n.as_u64().filter(|n| *n > 0)
}

fn page(p: &Value) -> Value {
    json!({
        "path": p["path"],
        "title": p["title"],
        "day": p["day"],
        "by": by(&p["by"]),
        "agents": p["agents"],
        // Said only when the words stayed as they were.
        "what": p["what"].as_str().filter(|what| *what != "text"),
    })
}

/// In the app “you” is the person at it; to an agent it would be the agent.
fn by(who: &Value) -> Value {
    if who == "you" {
        json!("user")
    } else {
        who.clone()
    }
}

fn todo(t: &Value) -> Value {
    json!({ "text": t["text"], "path": t["path"], "day": t["day"], "agent": t["agent"] })
}

fn project(p: &Value) -> Value {
    json!({
        "folder": p["folder"],
        "title": p["title"],
        "written": count(&p["written"]),
        "changed": count(&p["changed"]),
        "done": count(&p["done"]),
        "moves": p["moves"],
    })
}

fn agent(a: &Value) -> Value {
    json!({
        "client": a["client"],
        "pages": a["paths"].as_array().map(Vec::len).filter(|n| *n > 0),
        "done": count(&a["done"]),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn entry(n: usize) -> Value {
        json!({
            "path": format!("library/{n}.md"), "title": format!("Page {n}"), "icon": null,
            "kind": "page", "project": null, "at": 1, "day": "2026-10-23", "by": "you",
            "agents": [], "commit": null, "what": "text", "words": 3,
        })
    }

    fn found(changed: usize) -> Value {
        let changed: Vec<Value> = (0..changed).map(entry).collect();
        json!({
            "from": "2026-10-17", "to": "2026-10-23", "project": null, "written": [],
            "changed": changed, "journal": [], "done": [], "projects": [], "agents": [],
            "begun": [entry(0)], "trashed": 0, "history": true,
        })
    }

    #[test]
    fn a_long_list_is_cut_and_says_how_many_follow() {
        let out = told(&found(LISTED + 7));
        assert_eq!(out["changed"].as_array().unwrap().len(), LISTED);
        assert_eq!(out["more"], json!({ "changed": 7 }));
        assert_eq!(
            out["changed"][0],
            json!({ "path": "library/0.md", "title": "Page 0", "day": "2026-10-23", "by": "user" })
        );
        assert!(told(&found(LISTED)).get("more").is_none());
    }

    #[test]
    fn quiet_days_say_so_and_carry_nothing_empty() {
        let mut quiet = found(0);
        quiet["begun"] = json!([]);
        assert_eq!(
            told(&quiet),
            json!({ "from": "2026-10-17", "to": "2026-10-23", "message": "Nothing happened in these days." })
        );
        quiet["history"] = json!(false);
        assert_eq!(told(&quiet)["history"], NO_HISTORY);
        quiet["trashed"] = json!(2);
        assert!(told(&quiet).get("message").is_none());
    }

    #[test]
    fn a_first_day_is_real_and_not_after_the_last() {
        let last = "2026-10-23";
        assert_eq!(first("Week", last).unwrap(), "week");
        assert_eq!(first(last, last).unwrap(), last);
        assert!(first("2026-10-24", last).is_err());
        for bad in ["month", "2026-02-30", "7d"] {
            let why = first(bad, last).unwrap_err().to_string();
            assert!(why.contains(HELP), "{bad}: {why}");
        }
    }
}
