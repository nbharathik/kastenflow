//! A PDF's highlights as a person reads them: the parts of a passage that
//! runs over several pages are one, and all stand in the order of the text.

use std::collections::HashMap;

use super::{Highlight, one_line};

/// One marked passage.
#[derive(Debug, Clone, PartialEq)]
pub struct Passage {
    /// The highlight, with the whole text; for one over several pages its
    /// first part, whose id, page and card stand for the passage.
    pub highlight: Highlight,
    /// The ids of all its parts, the first one first.
    pub ids: Vec<String>,
}

/// The highlights as passages, in reading order: by page, then by column,
/// then from the top.
pub fn passages(highlights: &[Highlight]) -> Vec<Passage> {
    let mut groups: Vec<Vec<&Highlight>> = Vec::new();
    let mut known: HashMap<&str, usize> = HashMap::new();
    for h in highlights {
        let at = *known.entry(group_of(h)).or_insert_with(|| {
            groups.push(Vec::new());
            groups.len() - 1
        });
        groups[at].push(h);
    }
    let out: Vec<Passage> = groups.into_iter().filter_map(joined).collect();
    let mut placed: Vec<((u32, f64, f64), Passage)> = Vec::with_capacity(out.len());
    let columns = columns(&out);
    for passage in out {
        let h = &passage.highlight;
        let on_page = columns
            .iter()
            .find(|(page, _)| *page == h.page)
            .map_or(&[][..], |(_, found)| found);
        let top = h
            .rects
            .iter()
            .map(|r| r[1].max(r[3]))
            .fold(f64::MIN, f64::max);
        placed.push(((h.page, column_of(h, on_page), -top), passage));
    }
    placed.sort_by(|((page, column, top), _), (other, _)| {
        page.cmp(&other.0)
            .then(column.total_cmp(&other.1))
            .then(top.total_cmp(&other.2))
    });
    placed.into_iter().map(|(_, passage)| passage).collect()
}

/// The address of a spot in the PDF at `source`, as a page links to it:
/// `kasten:pdf/sources/x.pdf?page=3&highlight=ID`.
pub fn spot_link(source: &str, page: u32, id: &str) -> String {
    let path = crate::import::link_path(source);
    format!("kasten:pdf/{path}?page={page}&highlight={id}")
}

/// The id that the parts of one passage share: its first part's.
fn group_of(h: &Highlight) -> &str {
    h.group.as_deref().unwrap_or(&h.id)
}

/// The parts as one passage. Its first part is the one the others name, or
/// the one on the earliest page when that one is not there.
fn joined(mut parts: Vec<&Highlight>) -> Option<Passage> {
    parts.sort_by_key(|part| part.page);
    let first = parts
        .iter()
        .position(|part| group_of(part) == part.id)
        .unwrap_or(0);
    let mut highlight = (*parts.get(first)?).clone();
    if parts.len() > 1 {
        let texts: Vec<String> = parts.iter().map(|part| one_line(&part.text)).collect();
        highlight.text = texts.join(" ");
        if highlight.comment.is_none() {
            highlight.comment = parts.iter().find_map(|part| part.comment.clone());
        }
        let lead = parts.remove(first);
        parts.insert(0, lead);
    }
    Some(Passage {
        highlight,
        ids: parts.iter().map(|part| part.id.clone()).collect(),
    })
}

fn span(h: &Highlight) -> Option<(f64, f64)> {
    let left = h.rects.iter().map(|r| r[0].min(r[2])).reduce(f64::min)?;
    let right = h.rects.iter().map(|r| r[0].max(r[2])).reduce(f64::max)?;
    Some((left, right))
}

/// The columns of text each page shows by its highlights of several lines,
/// from the left: such a highlight is as wide as the text it is in, so two
/// that do not overlap stand in two columns.
fn columns(passages: &[Passage]) -> Vec<(u32, Vec<(f64, f64)>)> {
    let mut out: Vec<(u32, Vec<(f64, f64)>)> = Vec::new();
    for h in passages.iter().map(|p| &p.highlight) {
        let Some(found) = span(h).filter(|_| h.rects.len() > 1) else {
            continue;
        };
        match out.iter_mut().find(|(page, _)| *page == h.page) {
            Some((_, spans)) => spans.push(found),
            None => out.push((h.page, vec![found])),
        }
    }
    for (_, spans) in &mut out {
        spans.sort_by(|a, b| a.0.total_cmp(&b.0));
        let mut merged: Vec<(f64, f64)> = Vec::new();
        for (left, right) in spans.drain(..) {
            match merged.last_mut() {
                Some(last) if left < last.1 => last.1 = last.1.max(right),
                _ => merged.push((left, right)),
            }
        }
        *spans = merged;
    }
    out
}

/// Where the column of `h` stands from the left. One beside every known
/// column is in one of its own, right of those it stands behind.
fn column_of(h: &Highlight, columns: &[(f64, f64)]) -> f64 {
    let Some((left, right)) = span(h) else {
        return f64::MIN;
    };
    if let Some(own) = columns.iter().find(|c| left < c.1 && right > c.0) {
        return own.0;
    }
    columns
        .iter()
        .rfind(|c| c.1 <= left)
        .map_or(f64::MIN, |c| c.1)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(id: &str, page: u32, rects: &[[f64; 4]]) -> Highlight {
        Highlight {
            id: id.into(),
            page,
            rects: rects.to_vec(),
            text: id.into(),
            color: "yellow".into(),
            comment: None,
            card_id: None,
            created: None,
            card: None,
            group: None,
        }
    }

    fn order(highlights: &[Highlight]) -> Vec<String> {
        let found = passages(highlights);
        found.into_iter().map(|p| p.highlight.id).collect()
    }

    #[test]
    fn stand_by_page_and_from_the_top() {
        let all = [
            at("c", 2, &[[72., 700., 200., 712.]]),
            at("b", 1, &[[300., 100., 400., 112.]]),
            at("a", 1, &[[72., 500., 540., 512.], [72., 486., 200., 498.]]),
        ];
        assert_eq!(order(&all), ["a", "b", "c"]);
    }

    #[test]
    fn a_page_of_two_columns_is_read_column_by_column() {
        let all = [
            at(
                "right",
                1,
                &[[320., 700., 540., 712.], [320., 686., 500., 698.]],
            ),
            at("right-word", 1, &[[330., 740., 380., 752.]]),
            at("left-low", 1, &[[72., 90., 120., 102.]]),
            at(
                "left",
                1,
                &[[72., 300., 290., 312.], [72., 286., 200., 298.]],
            ),
        ];
        assert_eq!(order(&all), ["left", "left-low", "right-word", "right"]);
    }

    #[test]
    fn the_parts_over_several_pages_are_one_passage() {
        let mut second = at("two", 4, &[[72., 700., 200., 712.]]);
        second.group = Some("one".into());
        let mut first = at("one", 3, &[[72., 90., 200., 102.]]);
        first.group = Some("one".into());
        first.comment = Some("Mine".into());
        let found = passages(&[second, first]);
        assert_eq!(found.len(), 1);
        assert_eq!(found[0].ids, ["one", "two"]);
        assert_eq!(found[0].highlight.text, "one two");
        assert_eq!(found[0].highlight.page, 3);
        assert_eq!(found[0].highlight.comment.as_deref(), Some("Mine"));
    }
}
