//! `kasten search`: what the index finds, and what is to be said of the
//! filters in the query.

use kasten_core::Kasten;
use kasten_core::index::filters_in;

use crate::args::Args;
use crate::commands::{Outcome, json_text, open};
use crate::show::{say, say_err};

/// `kasten search QUERY [--limit N]`
pub fn search(args: &Args) -> Outcome {
    let query = args.positional[1..].join(" ");
    if query.trim().is_empty() {
        return Err(format!(
            "What to search for? {} search QUERY",
            crate::program()
        ));
    }
    let kasten = open(args)?;
    let hits = kasten
        .search(&query, args.number("--limit", 20)?)
        .map_err(|e| e.to_string())?;
    for why in filters_amiss(&kasten, &query, hits.is_empty()) {
        say_err!("{why}");
    }
    if args.has("--json") {
        say!("{}", json_text(serde_json::json!(hits)));
    } else if hits.is_empty() {
        say!("No matches.");
    } else {
        for hit in &hits {
            say!("{}  {}", hit.title, hit.path);
            if !hit.snippet.is_empty() {
                say!(
                    "    {}",
                    hit.snippet.split_whitespace().collect::<Vec<_>>().join(" ")
                );
            }
        }
    }
    Ok(0)
}

/// What is to be said of the query's filters: a day that cannot be read, and,
/// when nothing was found, a filter that no note passes even alone.
fn filters_amiss(kasten: &Kasten, query: &str, nothing: bool) -> Vec<String> {
    let (read, unread) = filters_in(query);
    let mut said: Vec<String> = unread
        .iter()
        .map(|filter| {
            format!("The day in {filter} cannot be read, so it was looked for as a word. Give YYYY-MM-DD, a month, a year or a word such as today")
        })
        .collect();
    if nothing {
        said.extend(
            read.iter()
                .filter(|filter| kasten.search(filter, 1).is_ok_and(|hits| hits.is_empty()))
                .map(|filter| format!("No note matches {filter}")),
        );
    }
    said
}
