//! Search over the words on boards and in diagrams. The files that changed
//! since the last search are read first, so an edit, an undo or a move is
//! found without anything having to say that it happened.

use serde_json::Value;

use super::Kasten;
use crate::board::{Canvas, read_board};
use crate::diagrams::describe::describe;
use crate::diagrams::{read_diagram, title_of};
use crate::error::Result;
use crate::index::{Filters, Thing, ThingsIn, parse_query};
use crate::search::ThingHit;
use crate::vault::FileStat;

const BOARD: &str = ".canvas";
const DIAGRAM: &str = ".drawio";
/// So one full board does not push every other out of the list.
const MOST_OF_ONE: usize = 3;

fn thing(node: &str, words: &str) -> Option<Thing> {
    let words = words.trim();
    (!words.is_empty()).then(|| Thing {
        node: node.to_owned(),
        words: words.to_owned(),
    })
}

/// What a board says: its stickies and shapes, sections, addresses and the
/// words on its connections, which lead to the thing they start from.
fn on_board(canvas: &Canvas) -> Vec<Thing> {
    let said = |of: &Value, key: &str| of.get(key).and_then(Value::as_str).unwrap_or("").to_owned();
    let nodes = canvas.nodes().iter().filter_map(|node| {
        let words = ["text", "label", "url"]
            .map(|key| said(node, key))
            .join(" ");
        thing(&said(node, "id"), &words)
    });
    let edges = canvas
        .edges()
        .iter()
        .filter_map(|edge| thing(&said(edge, "fromNode"), &said(edge, "label")));
    nodes.chain(edges).collect()
}

/// What a diagram says, on every page of it.
fn in_diagram(xml: &str) -> Vec<Thing> {
    let Ok(first) = describe(xml, None) else {
        return Vec::new();
    };
    let mut out = Vec::new();
    for page in &first.pages {
        let Ok(on) = describe(xml, Some(&page.id)) else {
            continue;
        };
        out.extend(on.nodes.iter().filter_map(|n| thing(&n.id, &n.label)));
        out.extend(on.groups.iter().filter_map(|g| thing(&g.id, &g.label)));
        out.extend(on.edges.iter().filter_map(|e| thing(&e.id, &e.label)));
    }
    out
}

impl Kasten {
    fn read_things(&self, stat: FileStat) -> ThingsIn {
        let name = stat.path.rsplit('/').next().unwrap_or(&stat.path);
        let (title, mut things) = if stat.path.ends_with(BOARD) {
            let canvas = read_board(&self.vault, &stat.path).ok();
            let title = canvas
                .as_ref()
                .and_then(|c| c.title().map(str::to_owned))
                .unwrap_or_else(|| name.trim_end_matches(BOARD).to_owned());
            (title, canvas.as_ref().map(on_board).unwrap_or_default())
        } else {
            let file = read_diagram(&self.vault, &stat.path).ok();
            (
                title_of(&stat.path),
                file.map(|f| in_diagram(&f.xml)).unwrap_or_default(),
            )
        };
        things.extend(thing("", &title));
        ThingsIn {
            stat,
            title,
            things,
        }
    }

    /// The things on boards and in diagrams whose words match, best first, and
    /// boards and diagrams whose title does. `project:` and `type:board` or
    /// `type:diagram` narrow it; the other filters are about notes, so with
    /// one of them nothing is found here.
    pub fn search_things(&self, query: &str, limit: usize) -> Result<Vec<ThingHit>> {
        let (words, filters) = parse_query(query);
        let ending = match filters.kind.as_deref() {
            None => "",
            Some("board") => BOARD,
            Some("diagram") => DIAGRAM,
            Some(_) => return Ok(Vec::new()),
        };
        let under = filters
            .project
            .as_ref()
            .map_or(String::new(), |p| format!("projects/{p}/"));
        let notes_only = Filters {
            project: None,
            kind: None,
            ..filters
        };
        if words.is_empty() || notes_only != Filters::default() || limit == 0 {
            return Ok(Vec::new());
        }
        // The index is of all of them, whoever asks; an AI is told of those it may see.
        let found: Vec<FileStat> = self
            .as_person(|| self.walked_files(&[BOARD, DIAGRAM]))?
            .into_iter()
            .filter(|stat| !crate::vault::in_templates(&stat.path))
            .collect();
        let stale = self.with_index(|index| index.stale_things(&found))?;
        // Read with the index free, so a slow file holds up no other search.
        let read: Vec<ThingsIn> =
            self.as_person(|| stale.into_iter().map(|s| self.read_things(s)).collect());
        let mut rows = self.with_index(|index| {
            index.put_things(&read)?;
            index.find_things(&words, ending, &under, limit.saturating_mul(10))
        })?;
        crate::veil::scope::sift(&mut rows, |row| &row.path);
        let mut hits: Vec<ThingHit> = Vec::new();
        for row in rows {
            if hits.iter().filter(|h| h.path == row.path).count() >= MOST_OF_ONE {
                continue;
            }
            hits.push(ThingHit {
                kind: if row.path.ends_with(BOARD) {
                    "board"
                } else {
                    "diagram"
                }
                .to_owned(),
                node: (!row.node.is_empty()).then_some(row.node),
                path: row.path,
                title: row.title,
                snippet: row.snippet,
            });
            if hits.len() == limit {
                break;
            }
        }
        Ok(hits)
    }
}
