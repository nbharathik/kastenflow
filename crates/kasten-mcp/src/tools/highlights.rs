//! What the user marked while reading: the highlights of PDFs and of pages
//! kept from the web, for an agent to read and to link to.

use kasten_core::sources::{COLORS, one_line, passages, shortened, spot_link};
use kasten_core::{Error, Kasten, Result};
use serde_json::{Value, json};

use super::read::may_see;
use crate::params_parity::ListHighlightsArgs;

/// The most characters of one quotation or comment in the answer.
const MOST_TEXT: usize = 2_000;

/// One highlight with what it is found by.
struct Found {
    source: String,
    title: String,
    words: String,
    color: String,
    comment: Option<String>,
    shown: Value,
}

/// `text` on one line, cut where it is very long.
fn brief(text: &str) -> String {
    shortened(text, MOST_TEXT, MOST_TEXT - 10)
}

fn in_pdfs(k: &Kasten, out: &mut Vec<Found>, unreadable: &mut Vec<Value>) -> Result<()> {
    let card = |card: Option<String>| card.filter(|path| may_see(k, path));
    for pdf in k.all_highlights()? {
        let path = &pdf.source.path;
        if !may_see(k, path) {
            continue;
        }
        if let Some(problem) = &pdf.source.problem {
            unreadable.push(json!({ "source": path, "problem": problem }));
        }
        for passage in passages(&pdf.highlights) {
            let h = passage.highlight;
            out.push(Found {
                source: path.clone(),
                title: pdf.source.title.clone(),
                shown: json!({
                    "id": h.id,
                    "source": path,
                    "title": pdf.source.title,
                    "page": h.page,
                    "link": spot_link(path, h.page, &h.id),
                    "card": card(h.card),
                }),
                words: h.text,
                color: h.color,
                comment: h.comment,
            });
        }
    }
    Ok(())
}

fn on_pages(k: &Kasten, out: &mut Vec<Found>, unreadable: &mut Vec<Value>) -> Result<()> {
    let card = |card: Option<String>| card.filter(|path| may_see(k, path));
    for page in k.all_text_highlights()? {
        // Only a page that read_note opens: one kept from agents is left out
        // with its highlights.
        if !may_see(k, &page.path) {
            continue;
        }
        if let Some(problem) = &page.problem {
            unreadable.push(json!({ "source": page.path, "problem": problem }));
        }
        let link = |id: &str| Some(format!("kasten:note/{}#highlight={id}", page.id.as_ref()?));
        for h in page.highlights {
            out.push(Found {
                source: page.path.clone(),
                title: page.title.clone(),
                shown: json!({
                    "id": h.id,
                    "source": page.path,
                    "title": page.title,
                    "url": page.url,
                    "section": h.anchor.section,
                    "link": link(&h.id),
                    "card": card(h.card),
                }),
                words: h.anchor.quote,
                color: h.color,
                comment: h.comment,
            });
        }
    }
    Ok(())
}

/// The path of the PDF or page that `reference` names: a PDF by its path or
/// title, a page as every tool finds one.
fn source_path(k: &Kasten, reference: &str) -> Result<String> {
    let wanted = reference.trim();
    let same = |text: &str| text.to_lowercase() == wanted.to_lowercase();
    let pdf = k
        .sources()?
        .into_iter()
        .find(|pdf| same(&pdf.path) || same(&pdf.title));
    match pdf {
        Some(pdf) => Ok(pdf.path),
        None => k.resolve(wanted),
    }
}

/// The highlights that match, in the order of their sources' titles and, in a
/// source, of the text; PDFs first.
pub(crate) fn list_highlights(k: &Kasten, a: ListHighlightsArgs) -> Result<Value> {
    if let Some(color) = &a.color
        && !COLORS.contains(&color.as_str())
    {
        return Err(Error::Invalid(format!(
            "A highlight is {}, not {color}",
            COLORS.join(", ")
        )));
    }
    let source = match a.source.as_deref().filter(|s| !s.trim().is_empty()) {
        Some(reference) => Some(source_path(k, reference)?),
        None => None,
    };
    let query = a.query.unwrap_or_default().to_lowercase();
    let words: Vec<&str> = query.split_whitespace().collect();
    let (mut all, mut unreadable) = (Vec::new(), Vec::new());
    in_pdfs(k, &mut all, &mut unreadable)?;
    on_pages(k, &mut all, &mut unreadable)?;
    if let Some(source) = &source {
        unreadable.retain(|told| told["source"] == source.as_str());
    }
    let wanted = |h: &Found| {
        let hay = || {
            let comment = h.comment.as_deref().unwrap_or_default();
            one_line(&format!("{} {} {comment}", h.title, h.words)).to_lowercase()
        };
        source.as_ref().is_none_or(|s| *s == h.source)
            && a.color.as_ref().is_none_or(|c| *c == h.color)
            && (words.is_empty() || {
                let hay = hay();
                words.iter().all(|w| hay.contains(w))
            })
    };
    all.retain(wanted);
    let total = all.len();
    let skip = a.skip.unwrap_or(0);
    let limit = a.limit.unwrap_or(50).clamp(1, 200);
    let highlights: Vec<Value> = all
        .into_iter()
        .skip(skip)
        .take(limit)
        .map(|found| {
            let mut shown = found.shown;
            shown["text"] = brief(&found.words).into();
            shown["color"] = found.color.into();
            shown["comment"] = found.comment.as_deref().map(brief).into();
            // What a highlight does not have is left out: short answers.
            if let Some(fields) = shown.as_object_mut() {
                fields.retain(|_, value| !value.is_null());
            }
            shown
        })
        .collect();
    let end = skip.saturating_add(highlights.len());
    let mut answer = json!({ "total": total, "highlights": highlights });
    if end < total && !answer["highlights"].as_array().is_none_or(Vec::is_empty) {
        answer["next"] = end.into();
    }
    if !unreadable.is_empty() {
        answer["unreadable"] = unreadable.into();
    }
    Ok(answer)
}
