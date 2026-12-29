//! The cover of a page, kept when the page moves to another folder: it is
//! named from where its page is (`../assets/a.png`), as the pictures in the
//! text are, which links/paths.rs keeps.

use crate::assets::refs::resolve_link;
use crate::import::link_path;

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
    use std::collections::HashMap;

    use super::super::paths::{Files, Follow};
    use super::*;

    const FILES: [&str; 4] = [
        "assets/a.png",
        "assets/b c.png",
        "library/trip (1).md",
        "sources/p.pdf",
    ];

    fn between(body: &str, was: &str, now: &str) -> Option<String> {
        let there = |at: &str| FILES.contains(&at);
        let files = Files::new([FILES[2]], &there);
        let moved = HashMap::from([(was.to_owned(), now.to_owned())]);
        Follow {
            before: &files,
            after: &files,
            moved: &moved,
        }
        .body(body, was, now)
    }

    fn moved(body: &str) -> Option<String> {
        between(body, "library/plan.md", "projects/trip/pages/plan.md")
    }

    #[test]
    fn a_cover_is_reached_from_the_new_folder() {
        let place = |at: &str| FILES.contains(&at).then(|| at.to_owned());
        let cover = |target, now| file_link(target, "library/plan.md", now, &place);
        let away = "projects/trip/pages/plan.md";
        assert_eq!(
            cover("../assets/a.png", away).as_deref(),
            Some("../../../assets/a.png")
        );
        assert_eq!(cover("../assets/x.png", away), None);
        assert_eq!(cover("../assets/a.png", "library/other.md"), None);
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
        let same = between("![](../assets/a.png)", "library/a.md", "library/b.md");
        assert_eq!(same, None);
    }
}
