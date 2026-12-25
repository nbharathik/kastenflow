//! To-dos done, read from a page's text before and after one change: a line
//! ticked, or the whole page when it is a task marked Done.

use crate::extract::extract;
use crate::frontmatter::split;
use crate::props::props_of;

/// The lines of a page that are to-dos, and whether the page is a finished
/// task itself.
#[derive(Debug, Clone, Default, PartialEq)]
pub(super) struct Todos {
    done: Vec<String>,
    open: Vec<String>,
    /// None when the page is no task.
    task: Option<bool>,
}

/// What a change did to the to-dos of one page.
#[derive(Debug, Default, PartialEq)]
pub(super) struct Ticked {
    pub done: Vec<String>,
    /// Open again, or taken back.
    pub undone: Vec<String>,
    /// Done before with the first words, and since then said with the second.
    pub reworded: Vec<(String, String)>,
    /// The page is a task that was finished, or that is open again.
    pub task: Option<bool>,
}

impl Todos {
    pub fn read(text: &str) -> Todos {
        let parts = split(text);
        let mut todos = Todos {
            task: task(parts.prefix),
            ..Todos::default()
        };
        if parts.body.contains('[') {
            for line in extract(parts.body).tasks {
                let list = if line.done {
                    &mut todos.done
                } else {
                    &mut todos.open
                };
                list.push(line.text);
            }
        }
        todos
    }
}

/// Whether the page is tagged `task`, and if so whether its status is Done.
fn task(prefix: &str) -> Option<bool> {
    if !prefix.contains("task") {
        return None;
    }
    let front = crate::frontmatter::read_map(prefix).ok()?;
    let tagged = match front.get("tags") {
        Some(serde_json::Value::Array(tags)) => tags.iter().filter_map(|t| t.as_str()).any(is_task),
        Some(serde_json::Value::String(tags)) => tags.split([',', ' ']).any(is_task),
        _ => false,
    };
    tagged.then(|| {
        props_of(prefix)
            .get("status")
            .and_then(|s| s.as_str())
            .is_some_and(|s| s.trim().eq_ignore_ascii_case("done"))
    })
}

fn is_task(tag: &str) -> bool {
    tag.trim()
        .trim_start_matches('#')
        .eq_ignore_ascii_case("task")
}

/// What is in `these` and not in `those`, as often as it is there more.
fn beyond(these: &[String], those: &[String]) -> Vec<String> {
    let mut left = those.to_vec();
    these
        .iter()
        .filter(|text| match left.iter().position(|t| t == *text) {
            Some(at) => {
                left.swap_remove(at);
                false
            }
            None => true,
        })
        .cloned()
        .collect()
}

/// The to-dos one change did, from the page's before and after it.
pub(super) fn ticked(before: &Todos, after: &Todos) -> Ticked {
    let mut opened = beyond(&after.open, &before.open);
    let mut closed = beyond(&before.open, &after.open);
    let mut gone = beyond(&before.done, &after.done);
    let mut out = Ticked::default();
    for text in beyond(&after.done, &before.done) {
        if let Some(at) = closed.iter().position(|t| *t == text) {
            closed.remove(at);
        } else if gone.iter().any(|t| !opened.contains(t)) {
            // No open line had these words, and a done line lost its own: the same line, reworded.
            let at = gone.iter().position(|t| !opened.contains(t)).unwrap_or(0);
            out.reworded.push((gone.remove(at), text));
            continue;
        }
        out.done.push(text);
    }
    for text in gone {
        if let Some(at) = opened.iter().position(|t| *t == text) {
            opened.remove(at);
            out.undone.push(text);
        }
    }
    out.task = match (before.task.unwrap_or(false), after.task) {
        (false, Some(true)) => Some(true),
        (true, Some(false)) => Some(false),
        _ => None,
    };
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn change(before: &str, after: &str) -> Ticked {
        ticked(&Todos::read(before), &Todos::read(after))
    }

    #[test]
    fn a_ticked_line_is_done_and_an_unticked_one_is_not() {
        let did = change("- [ ] Call\n- [ ] Write\n", "- [x] Call\n- [ ] Write\n");
        assert_eq!(did.done, ["Call"]);
        let back = change("- [x] Call\n", "- [ ] Call\n");
        assert_eq!(back.undone, ["Call"]);
        assert!(back.done.is_empty());
    }

    #[test]
    fn a_done_line_reworded_or_moved_is_not_done_again() {
        let same = change("- [x] Call\n- [x] Go\n", "- [x] Go\n- [x] Call\n");
        assert_eq!(same, Ticked::default());
        let did = change("- [x] Call\n", "- [x] Call Ada\n");
        assert!(did.done.is_empty());
        assert_eq!(did.reworded, [("Call".to_owned(), "Call Ada".to_owned())]);
    }

    #[test]
    fn a_line_written_done_and_the_same_words_twice_count_each() {
        assert_eq!(change("", "- [x] Rang\n").done, ["Rang"]);
        let did = change("- [ ] Run\n- [x] Run\n", "- [x] Run\n- [x] Run\n");
        assert_eq!(did.done, ["Run"]);
    }

    #[test]
    fn a_to_do_that_comes_again_is_done_once() {
        let did = change(
            "- [ ] Water every monday @2026-10-05\n",
            "- [x] Water every monday @2026-10-05\n- [ ] Water every monday @2026-10-12\n",
        );
        assert_eq!(did.done, ["Water every monday @2026-10-05"]);
        assert!(did.undone.is_empty());
    }

    #[test]
    fn a_task_page_is_done_with_its_status() {
        let page =
            |status: &str| format!("---\ntags: [task]\nprops:\n  status: {status}\n---\nWords\n");
        assert_eq!(change(&page("Doing"), &page("Done")).task, Some(true));
        assert_eq!(change(&page("Done"), &page("Doing")).task, Some(false));
        assert_eq!(change(&page("Done"), &page("Done")).task, None);
        assert_eq!(change("", "---\nstatus: Done\n---\n").task, None);
    }
}
