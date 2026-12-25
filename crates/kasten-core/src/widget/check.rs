//! The strict look at a widget that an agent wrote. Reading is kind to what a
//! person types; what a program writes should be right before it is saved, so
//! everything here refuses, in words that say what to write instead.

mod needs;
mod sums;
mod values;

use super::parse::{Level, Part, Problem, Widget, short};
use super::parts::{info, table};

/// What the checks have found so far.
struct Found(Vec<Problem>);

impl Found {
    fn add(&mut self, line: usize, text: impl Into<String>) {
        self.0.push(Problem {
            level: Level::Refuse,
            text: text.into(),
            line,
        });
    }
}

/// Lines that would end the block, or that Markdown would cut in two.
fn lines(source: &str, found: &mut Found) {
    for (n, line) in source.split('\n').enumerate() {
        let words = line.trim_start();
        if words.starts_with("```") || words.starts_with("~~~") {
            found.add(n, "A line of ``` or ~~~ would end the widget here");
        }
        if line.strip_suffix('\r').unwrap_or(line).contains('\r') {
            found.add(n, "This line holds a line break in its middle");
        }
    }
}

fn depth(part: &Part) -> usize {
    let mut deepest = 0;
    let mut next = vec![(part, 1)];
    while let Some((part, level)) = next.pop() {
        deepest = deepest.max(level);
        next.extend(part.parts.iter().map(|p| (p, level + 1)));
    }
    deepest
}

/// Whether the widget holds more than the table allows.
fn sizes(root: &Part, all: &[&Part], found: &mut Found) {
    let limits = table().limits;
    if all.len() > limits.parts {
        let text = format!("A widget holds at most {} parts", limits.parts);
        found.add(root.line, text);
    }
    if depth(root) > limits.depth {
        let text = format!("Parts stand at most {} deep in one another", limits.depth);
        found.add(root.line, text);
    }
    for part in all {
        let Some(info) = info(&part.kind) else {
            continue;
        };
        for (key, _) in info.settings.iter().filter(|(_, s)| s.repeat) {
            if part.all(key).count() > limits.rows {
                let text = format!("A part has at most {} lines of {key}", limits.rows);
                found.add(part.line, text);
            }
        }
    }
}

/// What is wrong with a widget, by the rules for what an agent may write.
/// Nothing in the list means that it may be saved.
pub fn check(source: &str) -> Vec<Problem> {
    let widget = Widget::parse(source);
    let mut found = Found(Vec::new());
    lines(source, &mut found);
    for problem in widget.problems {
        found.add(problem.line, problem.text);
    }
    if let Some(root) = &widget.part {
        let all = root.every();
        sizes(root, &all, &mut found);
        for part in &all {
            values::values(part, &mut found);
            needs::needs(part, &mut found);
        }
        sums::sums(&all, &mut found);
    }
    found.0.sort_by_key(|p| p.line);
    found.0
}

/// The refusals of `after` that `before` did not have: a change answers for
/// what it brought, not for what a person had written.
pub(crate) fn brought(before: &str, after: &str) -> Vec<Problem> {
    let mut had: Vec<String> = check(before).into_iter().map(|p| p.text).collect();
    check(after)
        .into_iter()
        .filter(|p| match had.iter().position(|text| *text == p.text) {
            Some(at) => {
                had.swap_remove(at);
                false
            }
            None => true,
        })
        .collect()
}
