//! What a part cannot do without, and settings that do not go together.

use super::super::parse::Part;
use super::super::parts::info;
use super::values::{field, number};
use super::{Found, short};

/// The cells of a row; `\|` is a bar inside a cell.
pub(super) fn cells(line: &str) -> Vec<String> {
    let mut cells = vec![String::new()];
    let mut letters = line.chars().peekable();
    while let Some(c) = letters.next() {
        match (c, cells.last_mut()) {
            ('\\', Some(cell)) if letters.peek() == Some(&'|') => {
                letters.next();
                cell.push('|');
            }
            ('|', _) => cells.push(String::new()),
            (c, Some(cell)) => cell.push(c),
            _ => {}
        }
    }
    cells.iter().map(|cell| cell.trim().to_owned()).collect()
}

/// The label of `Mile = 1.609`.
fn label(option: &str) -> &str {
    option
        .rsplit_once('=')
        .map_or(option, |(name, _)| name)
        .trim()
}

fn num(part: &Part, key: &str) -> Option<f64> {
    part.one(key).and_then(number)
}

/// Whether the part asks the vault for its rows.
fn asks(part: &Part) -> bool {
    ["show", "state", "when", "tag", "project", "page", "where"]
        .iter()
        .any(|key| part.one(key).is_some())
}

fn button(part: &Part, found: &mut Found) {
    let what = part
        .one("do")
        .map_or("add task".to_owned(), str::to_lowercase);
    if part.title.is_empty() {
        found.add(part.line, "A button needs words on it: button: Add a task");
    }
    let ask = part
        .one("ask")
        .is_some_and(|v| v.eq_ignore_ascii_case("yes"));
    let writes = matches!(what.as_str(), "add task" | "new page" | "journal line");
    if writes && !ask && part.one("text").is_none() {
        found.add(
            part.line,
            format!("A button that does “{what}” needs text: what it writes (or ask: yes)"),
        );
    }
}

fn rows(part: &Part, found: &mut Found) {
    let columns = part.one("columns").map(|line| cells(line).len());
    if let Some(columns) = columns {
        let made = columns + part.all("calc").count();
        for row in part.all("row").filter(|r| cells(&r.value).len() > columns) {
            let text = format!(
                "This row has {} cells for {columns} columns (a | inside a cell is written \\|)",
                cells(&row.value).len()
            );
            found.add(row.line, text);
        }
        for total in part.all("total").filter(|t| cells(&t.value).len() > made) {
            found.add(
                total.line,
                format!("total has more cells than the {made} columns"),
            );
        }
    }
    for total in part.all("total") {
        for cell in cells(&total.value) {
            if !matches!(cell.to_lowercase().as_str(), "" | "sum" | "average") {
                let text = format!(
                    "Under a column stands sum, average or nothing, not “{}”",
                    short(&cell)
                );
                found.add(total.line, text);
            }
        }
    }
    let some = columns.is_some() || part.one("row").is_some() || part.one("table").is_some();
    if !some && !asks(part) && part.one("by").is_none() {
        let text = format!(
            "A {} needs rows (columns: A | B, then row: a | 1), a table of the page, or a question (show: tasks)",
            part.kind
        );
        found.add(part.line, text);
    }
    if part.kind == "chart" && !some && asks(part) && part.one("by").is_none() {
        found.add(
            part.line,
            "A chart of tasks or pages needs by: what they are grouped by, such as by: week",
        );
    }
}

fn takes(part: &Part, found: &mut Found) {
    let take = part.one("take").map(str::to_lowercase);
    if take.is_some_and(|t| t != "count") && part.one("property").is_none() {
        found.add(
            part.line,
            "take needs property: the number property it is worked out from",
        );
    }
}

fn choice(part: &Part, found: &mut Found) {
    let labels: Vec<&str> = part.all("option").map(|o| label(&o.value)).collect();
    if labels.iter().all(|label| label.is_empty()) {
        found.add(
            part.line,
            "A choice needs options, a line for each: option: Small",
        );
    } else if let Some(value) = part.all("value").next()
        && !value.value.is_empty()
        && !labels
            .iter()
            .any(|label| label.eq_ignore_ascii_case(&value.value))
    {
        let text = format!(
            "“{}” is none of the options: {}",
            short(&value.value),
            short(&labels.join(", "))
        );
        found.add(value.line, text);
    }
}

fn steps(part: &Part, found: &mut Found) {
    let steps = part.all("step").filter(|s| !s.value.is_empty()).count();
    if steps == 0 {
        found.add(part.line, "Steps need a line for each: step: Pack the tent");
    }
    for done in part.all("done") {
        let numbers = done
            .value
            .split(',')
            .filter_map(|n| n.trim().parse::<usize>().ok());
        if numbers.max().is_some_and(|n| n > steps) {
            let text = format!("done names a step that is not there; there are {steps}");
            found.add(done.line, text);
        }
    }
}

fn widths(part: &Part, found: &mut Found) {
    let Some(widths) = part.all("widths").next().filter(|w| !w.value.is_empty()) else {
        return;
    };
    let each: Vec<Option<f64>> = widths.value.split('/').map(|w| number(w.trim())).collect();
    let good = each.iter().all(|w| w.is_some_and(|w| w > 0.0));
    if !good || each.len() != part.parts.len() {
        let text = format!(
            "widths is a number for each of the {} parts, such as 60/40",
            part.parts.len()
        );
        found.add(widths.line, text);
    }
}

fn ends(part: &Part, found: &mut Found) {
    let default = |key| (part.kind == "slider").then_some(key);
    let min = num(part, "min").or(default(0.0));
    let max = num(part, "max").or(default(100.0));
    if let (Some(min), Some(max)) = (min, max)
        && min >= max
    {
        found.add(
            part.line,
            format!("min ({min}) must be less than max ({max})"),
        );
    }
    if num(part, "step").is_some_and(|step| step <= 0.0) {
        found.add(part.line, "step is more than 0");
    }
}

/// The title is asked anyway, so a form without properties is one too.
fn form(part: &Part, found: &mut Found) {
    if part
        .one("tag")
        .is_none_or(|tag| tag.trim_start_matches('#').is_empty())
    {
        found.add(
            part.line,
            "A form needs tag: the tag each new page gets, such as tag: book",
        );
    }
    let mut asked: Vec<String> = Vec::new();
    for ask in part.all("ask").filter(|a| !a.value.is_empty()) {
        let key = ask.value.split(" (").next().unwrap_or_default();
        let key = key.trim().to_lowercase();
        if asked.contains(&key) {
            found.add(
                ask.line,
                format!("“{}” is asked for twice", short(&ask.value)),
            );
        }
        asked.push(key);
    }
}

/// What is missing in a part, or does not go together.
pub(super) fn needs(part: &Part, found: &mut Found) {
    if info(&part.kind).is_some_and(|i| i.holds_parts()) && part.parts.is_empty() {
        let text = format!("A {} needs parts in it, such as “- text: Words”", part.kind);
        found.add(part.line, text);
    }
    match part.kind.as_str() {
        "button" => button(part, found),
        "countdown" if part.one("to").is_none() && part.one("timer").is_none() => found.add(
            part.line,
            "A countdown needs to: a day such as 2026-12-31, or timer: such as 25m",
        ),
        "table" => rows(part, found),
        "chart" => {
            rows(part, found);
            takes(part, found);
        }
        "number" => takes(part, found),
        "choice" => choice(part, found),
        "steps" => steps(part, found),
        "columns" => widths(part, found),
        "tabs" if num(part, "open").is_some_and(|n| n > part.parts.len() as f64) => found.add(
            part.line,
            format!(
                "open is the number of a tab; there are {}",
                part.parts.len()
            ),
        ),
        "slider" | "counter" => ends(part, found),
        "field" => field(part, found),
        "form" => form(part, found),
        "text" if part.title.is_empty() && part.one("more").is_none() => {
            found.add(part.line, "A text needs words: text: Hello");
        }
        "sum" if part.one("formula").is_none() => {
            found.add(
                part.line,
                "A sum needs a formula, such as formula: price * 2",
            );
        }
        _ => {}
    }
}
