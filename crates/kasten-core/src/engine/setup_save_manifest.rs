//! The words of a setup being saved: its icon, its one-line summary and the
//! manifest file that lists what it keeps (setup_save_plan.rs works out which).

use serde_json::{Map, Value};

use crate::error::{Error, Result};
use crate::frontmatter::yaml_scalar;
use crate::note::NoteMeta;

/// The most properties are kept, in bytes of JSON.
const MAX_PROPS_BYTES: usize = 10 * 1024;

fn plural(n: usize, one: &str, many: &str) -> String {
    format!("{n} {}", if n == 1 { one } else { many })
}

/// The emoji a setup shows: the project's, if it has one.
pub(super) fn icon_of(page: &NoteMeta) -> String {
    match page.icon.as_deref() {
        Some(icon)
            if !icon.is_empty()
                && icon.chars().count() <= 8
                && !icon.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') =>
        {
            icon.to_owned()
        }
        _ => "🗂️".to_owned(),
    }
}

/// What the setup holds, in a sentence, from how many of each there are.
pub(super) fn summary_of(counts: &[(usize, &str, &str)]) -> String {
    let parts: Vec<String> = counts
        .iter()
        .filter(|(n, ..)| *n > 0)
        .map(|(n, one, many)| plural(*n, one, many))
        .collect();
    match parts.split_last() {
        None => "A project to start from, kept as it is.".to_owned(),
        Some((last, [])) => format!("{last} saved from one of your projects."),
        Some((last, rest)) => format!(
            "{} and {last} saved from one of your projects.",
            rest.join(", ")
        ),
    }
}

/// The manifest, written so a person can read and change it. `lists` is what
/// it keeps, by key (`pages`, `boards`…, `tags`).
pub(super) fn manifest_text(
    title: &str,
    icon: &str,
    summary: &str,
    home: &str,
    props: &Map<String, Value>,
    lists: &[(&str, &[String])],
) -> Result<String> {
    let mut out = format!(
        "name: {}\nicon: {}\nsummary: {}\nhome: {}\n",
        yaml_scalar(title),
        yaml_scalar(icon),
        yaml_scalar(summary),
        yaml_scalar(home)
    );
    if !props.is_empty() {
        let json = serde_json::to_string(props).map_err(|e| Error::Invalid(e.to_string()))?;
        if json.len() > MAX_PROPS_BYTES {
            return Err(Error::Invalid(
                "The project's properties are too large to keep in a setup".to_owned(),
            ));
        }
        out.push_str(&format!("props: {json}\n"));
    }
    for (key, list) in lists {
        if !list.is_empty() {
            out.push_str(&format!("{key}:\n"));
            for item in *list {
                out.push_str(&format!("  - {}\n", yaml_scalar(item)));
            }
        }
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_icon_is_an_emoji_or_the_default() {
        let mut page = crate::note::meta_for("projects/a/_project.md", "---\ntitle: A\n---\n", 0);
        page.icon = Some("🎓".to_owned());
        assert_eq!(icon_of(&page), "🎓");
        page.icon = Some("folder".to_owned());
        assert_eq!(icon_of(&page), "🗂️");
        page.icon = None;
        assert_eq!(icon_of(&page), "🗂️");
    }

    #[test]
    fn the_summary_counts_what_there_is() {
        let of = |p, b, t| {
            summary_of(&[
                (p, "page", "pages"),
                (b, "whiteboard", "whiteboards"),
                (t, "tag database", "tag databases"),
            ])
        };
        assert_eq!(of(0, 0, 0), "A project to start from, kept as it is.");
        assert_eq!(of(0, 1, 0), "1 whiteboard saved from one of your projects.");
        assert_eq!(
            of(2, 1, 1),
            "2 pages, 1 whiteboard and 1 tag database saved from one of your projects."
        );
    }

    #[test]
    fn the_manifest_lists_what_is_kept_and_refuses_huge_props() {
        let none = Map::new();
        let text = manifest_text(
            "Kit",
            "🗂️",
            &summary_of(&[(1, "page", "pages"), (0, "tag", "tags")]),
            "pages/a.md",
            &none,
            &[("pages", &["pages/a.md".into()]), ("tags", &[])],
        )
        .unwrap();
        assert!(
            text.starts_with("name: Kit\n") && text.contains("pages:\n  - pages/a.md\n"),
            "{text}"
        );
        assert!(
            !text.contains("tags:") && !text.contains("props:"),
            "{text}"
        );
        let mut big = Map::new();
        big.insert("k".into(), Value::String("x".repeat(MAX_PROPS_BYTES)));
        assert!(manifest_text("Kit", "🗂️", "s", "h", &big, &[]).is_err());
    }
}
