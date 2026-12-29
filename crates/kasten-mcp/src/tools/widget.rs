//! The `widget` tool: a widget (docs/widgets.md) added to a page, changed or taken out in one
//! call. The tool finds the widget by its title on the page as it is now, checks what is written,
//! and makes the steps of a page edit, so the locks, the review, the history and the undo are
//! those of every other edit. `list` and `help` only read.

use kasten_core::agent::{AgentOp, Session};
use kasten_core::pages::{BlockRef, Kind, Page, PageStep};
use kasten_core::sections::append_under;
use kasten_core::widget::{HELP, PageWidget, Part, Widget, check, fence, is_widget, widgets_of};
use kasten_core::{Error, Kasten, Result};
use serde_json::{Value, json};

use super::lookup::{Lookup, Staged, Writes, locked};
use super::write::agent_in;
use crate::params_widget::{WidgetAction, WidgetArgs};

fn invalid(message: impl Into<String>) -> Error {
    Error::Invalid(message.into())
}

pub(crate) fn widget(k: &Kasten, s: &Session, writes: Writes, a: WidgetArgs) -> Result<Value> {
    fits(&a)?;
    match (a.action, writes) {
        (WidgetAction::Help, _) => Ok(json!({ "help": HELP })),
        (WidgetAction::List, Writes::Direct) => list(k, &a),
        (WidgetAction::List, Writes::Staged(set)) => {
            let set = &locked(set);
            list(&Staged { kasten: k, set }, &a)
        }
        _ => agent_in(k, s, writes, |l| widget_op(l, a)),
    }
}

/// Refuses a field the action has no use for: a call that names a part to take out, say, must
/// not take out the whole widget.
fn fits(a: &WidgetArgs) -> Result<()> {
    use WidgetAction::{Add, Change, Remove};
    let given: [(&str, bool, &[WidgetAction]); 6] = [
        ("widget", a.widget.is_some(), &[Add, Change]),
        ("under", a.under.is_some(), &[Add]),
        ("after", a.after.is_some(), &[Add]),
        ("block", a.block.is_some(), &[Change, Remove]),
        ("set", a.set.is_some(), &[Change]),
        ("part", a.part.is_some(), &[Change]),
    ];
    match given
        .iter()
        .find(|(_, there, actions)| *there && !actions.contains(&a.action))
    {
        Some((field, ..)) => Err(invalid(format!(
            "{} takes no {field}. Nothing was written",
            a.action.name()
        ))),
        None => Ok(()),
    }
}

fn page_of(k: &dyn Lookup, a: &WidgetArgs) -> Result<(String, String)> {
    let note = a
        .note
        .as_deref()
        .map(str::trim)
        .filter(|n| !n.is_empty())
        .ok_or_else(|| {
            invalid(format!(
                "{} needs a note: its id, title or path",
                a.action.name()
            ))
        })?;
    let path = k.resolve(note)?;
    let body = k.body_of(&path)?;
    Ok((path, body))
}

fn list(k: &dyn Lookup, a: &WidgetArgs) -> Result<Value> {
    let (path, body) = page_of(k, a)?;
    let widgets: Vec<Value> = widgets_of(&body)
        .into_iter()
        .map(|w| {
            let mut out = json!({
                "block": { "block": w.block, "hash": w.hash },
                "kind": w.kind,
                "title": w.title,
                "text": w.source,
            });
            if !w.problems.is_empty() {
                out["problems"] = json!(w.problems);
            }
            out
        })
        .collect();
    Ok(json!({ "path": path, "widgets": widgets }))
}

/// The change as an op, for a call of its own and for one in a batch.
pub(crate) fn widget_op(k: &dyn Lookup, a: WidgetArgs) -> Result<AgentOp> {
    fits(&a)?;
    if a.action.reads() {
        return Err(invalid(format!(
            "{} changes nothing; call it on its own",
            a.action.name()
        )));
    }
    let (path, body) = page_of(k, &a)?;
    let step = match a.action {
        WidgetAction::Add => match added(&body, &a)? {
            Added::Step(step) => step,
            Added::AtEnd(markdown) => {
                return Ok(AgentOp::Append {
                    path,
                    markdown,
                    heading: None,
                });
            }
        },
        WidgetAction::Change => changed(&body, &a)?,
        _ => PageStep::Delete {
            block: reference(&found(&body, a.block.as_ref())?),
        },
    };
    Ok(AgentOp::EditPage {
        path,
        steps: vec![step],
        reason: a.reason,
    })
}

/// Puts a change to a widget with the change before it when both are to the same widget of the
/// same page: the two name it as it is now, so they are made together. The op comes back when it
/// stands on its own.
pub(super) fn joined(before: Option<&mut AgentOp>, op: AgentOp) -> Option<AgentOp> {
    if let (
        Some(AgentOp::EditPage {
            path: there, steps, ..
        }),
        AgentOp::EditPage {
            path, steps: more, ..
        },
    ) = (before, &op)
        && there == path
        && let (Some(PageStep::Widget { block: last, .. }), [PageStep::Widget { block, .. }]) =
            (steps.last(), more.as_slice())
        && last == block
    {
        steps.extend(more.iter().cloned());
        return None;
    }
    Some(op)
}

enum Added {
    Step(PageStep),
    AtEnd(String),
}

fn added(body: &str, a: &WidgetArgs) -> Result<Added> {
    let text = a
        .widget
        .as_deref()
        .ok_or_else(|| invalid("add needs widget: its lines, such as “counter: Water”"))?;
    let markdown = fence(&checked(text)?);
    let page = Page::parse(body);
    let (after, at_end_of_heading) = match (&a.after, a.under.as_deref()) {
        (Some(_), Some(_)) => return Err(invalid("add takes after or under, not both")),
        (Some(block), None) => (Some(block_ref(block)?), None),
        (None, Some(under)) => (None, Some(heading(&page, under)?)),
        (None, None) => {
            // Added as text, so that several of one batch keep their order; as a step when the
            // page's end would swallow it (a fence left open), which the step refuses in words.
            // With the line ends of the page, which a step sees to by itself.
            let markdown = match body.contains("\r\n") {
                true => markdown.replace("\r\n", "\n").replace('\n', "\r\n"),
                false => markdown.clone(),
            };
            let grown = append_under(body, &markdown, None)?;
            let last = page.blocks.iter().rfind(|b| b.depth == 0);
            match last {
                Some(last) if widgets_of(&grown).len() != widgets_of(body).len() + 1 => (
                    Some(BlockRef {
                        block: last.id.clone(),
                        hash: last.hash.clone(),
                    }),
                    None,
                ),
                _ => return Ok(Added::AtEnd(markdown)),
            }
        }
    };
    Ok(Added::Step(PageStep::Insert {
        before: None,
        after,
        at_end_of_heading,
        markdown,
    }))
}

/// The first heading with these words, as `append` finds one.
fn heading(page: &Page, under: &str) -> Result<BlockRef> {
    let wanted = under.trim().trim_start_matches('#').trim().to_lowercase();
    let headings = || page.blocks.iter().filter(|b| b.kind == Kind::Heading);
    let words = |b: &kasten_core::pages::Block| b.heading_path.last().cloned().unwrap_or_default();
    headings()
        .find(|b| words(b).trim().to_lowercase() == wanted)
        .map(|b| BlockRef {
            block: b.id.clone(),
            hash: b.hash.clone(),
        })
        .ok_or_else(|| {
            let there: Vec<String> = headings()
                .take(12)
                .map(|b| format!("“{}”", words(b)))
                .collect();
            let there = if there.is_empty() {
                "It has no headings".to_owned()
            } else {
                format!("It has: {}", there.join(", "))
            };
            invalid(format!(
                "No heading “{}” in this note. {there}",
                under.trim()
            ))
        })
}

fn changed(body: &str, a: &WidgetArgs) -> Result<PageStep> {
    let there = found(body, a.block.as_ref())?;
    let block = reference(&there);
    match (&a.set, &a.widget) {
        (Some(set), None) if !set.is_empty() => {
            let path = part_path(&there.source, a.part.as_ref())?;
            Ok(PageStep::Widget {
                block,
                path,
                set: set.clone(),
            })
        }
        (None, Some(text)) if a.part.is_none() => Ok(PageStep::Replace {
            block,
            markdown: fence(&checked(text)?),
        }),
        (None, Some(_)) => Err(invalid(
            "part goes with set; widget is the whole widget written again",
        )),
        _ => Err(invalid(
            "change needs either set ({setting: value}) or widget (all its lines again)",
        )),
    }
}

/// The lines of a widget an agent sent, without the fence it may have put round them; refused
/// with every problem when it may not be written.
fn checked(text: &str) -> Result<String> {
    let source = bare(text)?;
    let problems = check(&source);
    if problems.is_empty() {
        return Ok(source);
    }
    let lines: Vec<String> = problems
        .iter()
        .map(|p| format!("Line {}: {}.", p.line + 1, p.text.trim_end_matches('.')))
        .collect();
    Err(invalid(format!(
        "The widget cannot be written like this, so nothing was written. {} Action help lists the parts and settings",
        lines.join(" ")
    )))
}

/// The text between the fences, or the text as it is when it has none.
fn bare(text: &str) -> Result<String> {
    let text = text.trim_matches(['\n', '\r']);
    let first = text.lines().next().unwrap_or_default().trim();
    let mark = if first.starts_with("~~~") { '~' } else { '`' };
    let info = first.trim_start_matches(mark);
    let long = first.len() - info.len();
    if long < 3 {
        return Ok(text.trim_end().to_owned());
    }
    if !info.trim().is_empty() && !is_widget(info) {
        return Err(invalid(format!(
            "This is a block of “{}”, not a widget. Nothing was written",
            info.trim()
        )));
    }
    let closes = |line: &str| {
        let line = line.trim();
        line.len() >= long && line.chars().all(|c| c == mark)
    };
    let mut rest = text.split_inclusive('\n').skip(1);
    let inside: String = rest.by_ref().take_while(|line| !closes(line)).collect();
    if rest.any(|line| !line.trim().is_empty()) {
        return Err(invalid(
            "Send one widget at a time, with no other text round it. Nothing was written",
        ));
    }
    Ok(inside.trim_end().to_owned())
}

/// A block as a call names it, with the hash that says it is still the one that was read.
fn block_ref(value: &Value) -> Result<BlockRef> {
    serde_json::from_value(value.clone())
        .map_err(|_| invalid("A block is named as {\"block\": \"b3\", \"hash\": \"…\"}"))
}

fn reference(widget: &PageWidget) -> BlockRef {
    BlockRef {
        block: widget.block.clone(),
        hash: widget.hash.clone(),
    }
}

/// The widget a call names, or the page's only one.
fn found(body: &str, named: Option<&Value>) -> Result<PageWidget> {
    let mut all = widgets_of(body);
    if all.is_empty() {
        return Err(invalid("This page has no widget"));
    }
    let there = all
        .iter()
        .map(|w| match w.title.as_str() {
            "" => format!("{} ({})", w.block, w.kind),
            title => format!("“{title}” ({}, {})", w.kind, w.block),
        })
        .collect::<Vec<_>>()
        .join(", ");
    let at: Vec<usize> = match named.filter(|v| !v.is_null()) {
        None => (0..all.len()).collect(),
        Some(Value::String(name)) => {
            let name = name.trim().to_lowercase();
            let by = |same: &dyn Fn(&PageWidget) -> bool| -> Vec<usize> {
                (0..all.len()).filter(|&n| same(&all[n])).collect()
            };
            // An id is one widget's alone; a kind is a name when only one has it.
            [
                by(&|w| w.block == name),
                by(&|w| w.title.to_lowercase() == name),
                by(&|w| w.kind == name),
            ]
            .into_iter()
            .find(|at| !at.is_empty())
            .ok_or_else(|| invalid(format!("No widget “{name}” on this page. It has: {there}")))?
        }
        Some(value) => {
            let block = block_ref(value)?;
            let same: Vec<usize> = (0..all.len())
                .filter(|&n| all[n].hash.eq_ignore_ascii_case(block.hash.trim()))
                .collect();
            let exact = same
                .iter()
                .copied()
                .find(|&n| all[n].block == block.block.trim());
            let at = exact.map_or(same, |n| vec![n]);
            if at.is_empty() {
                return Err(invalid(format!(
                    "The widget {} changed since you read it, so nothing was written. The page has: {there}. List them again",
                    block.block
                )));
            }
            at
        }
    };
    match at.as_slice() {
        [one] => Ok(all.swap_remove(*one)),
        _ => Err(invalid(format!(
            "Say which widget with block (its title or id). The page has: {there}"
        ))),
    }
}

/// Every part inside a widget with its path.
fn parts_of<'a>(part: &'a Part, path: Vec<usize>, all: &mut Vec<(Vec<usize>, &'a Part)>) {
    for (n, inner) in part.parts.iter().enumerate() {
        let mut inside = path.clone();
        inside.push(n);
        all.push((inside.clone(), inner));
        parts_of(inner, inside, all);
    }
}

/// Where the part a call names stands in the widget; the widget itself when it names none.
fn part_path(source: &str, part: Option<&Value>) -> Result<Vec<usize>> {
    let part = match part {
        None | Some(Value::Null) => return Ok(Vec::new()),
        Some(part) => part,
    };
    let Some(root) = Widget::parse(source).part else {
        return Err(invalid("This widget cannot be read; write it whole"));
    };
    let mut all = Vec::new();
    parts_of(&root, Vec::new(), &mut all);
    let number = |v: &Value| v.as_u64().and_then(|n| usize::try_from(n).ok());
    let at: Vec<Vec<usize>> = match part {
        Value::String(title) => {
            let title = title.trim().to_lowercase();
            let own = root.title.to_lowercase() == title;
            own.then(Vec::new)
                .into_iter()
                .chain(
                    all.iter()
                        .filter(|(_, p)| {
                            p.title.to_lowercase() == title
                                || p.one("name").is_some_and(|n| n.to_lowercase() == title)
                        })
                        .map(|(path, _)| path.clone()),
                )
                .collect()
        }
        Value::Array(path) => path
            .iter()
            .map(number)
            .collect::<Option<Vec<usize>>>()
            .filter(|path| root.at(path).is_some())
            .into_iter()
            .collect(),
        other => number(other)
            .map(|n| vec![n])
            .filter(|path| root.at(path).is_some())
            .into_iter()
            .collect(),
    };
    match at.as_slice() {
        [one] => Ok(one.clone()),
        several => {
            let there: Vec<String> = all
                .iter()
                .take(40)
                .map(|(path, p)| format!("{path:?} {}", format!("{} {}", p.kind, p.title).trim()))
                .collect();
            let there = if there.is_empty() {
                "It holds no parts; leave part out".to_owned()
            } else {
                format!("It holds: {}", there.join(", "))
            };
            Err(invalid(format!(
                "{} {part} in this widget. {there}",
                if several.is_empty() {
                    "There is no part"
                } else {
                    "More than one part is"
                }
            )))
        }
    }
}
