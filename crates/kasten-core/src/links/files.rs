//! Links to files, kept when their page moves to another folder. A picture is
//! linked from where its page is (`![](../assets/a.png)`), so a page that goes
//! from the library into a project would lose every picture it shows.

use crate::assets::refs::resolve_link;
use crate::cite::scan::code_spans;
use crate::extract::fence_after;
use crate::import::link_path;
use crate::trash::naming::link_targets;

/// `body`, written at the page `was`, with each relative link to a file going
/// there still from the page `now`. `place` gives where the file a link led to
/// is now, or None when there is no such file: that link stays as written, as
/// do web links and code. None when nothing changed.
pub(super) fn keep_file_links(
    body: &str,
    was: &str,
    now: &str,
    place: &dyn Fn(&str) -> Option<String>,
) -> Option<String> {
    if folder(was) == folder(now) {
        return None;
    }
    let mut out = String::with_capacity(body.len() + 64);
    let mut copied = 0;
    let mut fence = None;
    let mut start = 0;
    for raw in body.split_inclusive('\n') {
        let base = start;
        start += raw.len();
        let line = raw.trim_end_matches(['\n', '\r']);
        let (after, marker) = fence_after(fence, line);
        fence = after;
        if marker || fence.is_some() {
            continue;
        }
        let mut targets: Vec<(usize, &str)> = link_targets(line, &code_spans(line))
            .into_iter()
            .map(|target| (target.as_ptr() as usize - line.as_ptr() as usize, target))
            .collect();
        targets.sort_unstable();
        for (at, target) in targets {
            // One target can be found in two ways.
            if base + at < copied {
                continue;
            }
            if let Some(link) = file_link(target, was, now, place) {
                out.push_str(&body[copied..base + at]);
                out.push_str(&link);
                copied = base + at + target.len();
            }
        }
    }
    if copied == 0 {
        return None;
    }
    out.push_str(&body[copied..]);
    Some(out)
}

/// The relative link `target`, written at the page `was`, as the page `now`
/// writes it; None when it stays.
pub(super) fn file_link(
    target: &str,
    was: &str,
    now: &str,
    place: &dyn Fn(&str) -> Option<String>,
) -> Option<String> {
    if folder(was) == folder(now) || target.starts_with('/') {
        return None;
    }
    let file = place(&resolve_link(was, target)?)?;
    let part = target.find(['?', '#']).unwrap_or(target.len());
    let link = format!(
        "{}{}",
        relative(now, &file, &target[..part]),
        &target[part..]
    );
    (link != target).then_some(link)
}

fn folder(path: &str) -> &str {
    path.rsplit_once('/').map_or("", |(folder, _)| folder)
}

/// `file` as a link from the page `from`, in plain letters where the link it
/// replaces was written so.
fn relative(from: &str, file: &str, written: &str) -> String {
    let base: Vec<&str> = folder(from).split('/').filter(|p| !p.is_empty()).collect();
    let to: Vec<&str> = file.split('/').collect();
    let common = base
        .iter()
        .zip(&to[..to.len() - 1])
        .take_while(|(a, b)| a == b)
        .count();
    let rest = to[common..].join("/");
    let plain = written.contains(' ') || written.contains(['(', ')']);
    format!(
        "{}{}",
        "../".repeat(base.len() - common),
        if plain { rest } else { link_path(&rest) }
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    fn moved(body: &str) -> Option<String> {
        let files = [
            "assets/a.png",
            "assets/b c.png",
            "library/trip (1).md",
            "sources/p.pdf",
        ];
        keep_file_links(
            body,
            "library/plan.md",
            "projects/trip/pages/plan.md",
            &|at| files.contains(&at).then(|| at.to_owned()),
        )
    }

    #[test]
    fn files_are_reached_from_the_new_folder() {
        assert_eq!(
            moved(
                "![A](../assets/a.png \"Title\") ![](../assets/b%20c.png) ![](<../assets/b c.png>)\r\n\
                 | <img src=\"../assets/a.png\" width=40> | [p](../sources/p.pdf#page=3) |\n\
                 [t](<trip (1).md>)\n\n[l]: ../assets/a.png\n"
            )
            .as_deref(),
            Some(
                "![A](../../../assets/a.png \"Title\") ![](../../../assets/b%20c.png) ![](<../../../assets/b c.png>)\r\n\
                 | <img src=\"../../../assets/a.png\" width=40> | [p](../../../sources/p.pdf#page=3) |\n\
                 [t](<../../../library/trip (1).md>)\n\n[l]: ../../../assets/a.png\n"
            )
        );
    }

    #[test]
    fn what_is_no_file_stays_as_written() {
        let body = "[w](https://a.b/assets/a.png) [r](/assets/a.png) [h](#part) [gone](../assets/x.png) `![](../assets/a.png)`\n```\n![](../assets/a.png)\n```\n";
        assert_eq!(moved(body), None);
        let same = keep_file_links(
            "![](../assets/a.png)",
            "library/a.md",
            "library/b.md",
            &|at| Some(at.to_owned()),
        );
        assert_eq!(same, None);
    }
}
