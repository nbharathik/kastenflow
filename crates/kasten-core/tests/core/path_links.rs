//! Markdown links by path (`[Rome](../Trips/rome.md)`) through a rename and a
//! move: each goes on leading where it led, only its address changes, and one
//! undo gives every byte back.

use std::fs;

use crate::change_sets::{open, snapshot};
use crate::common::{NOW, TempVault};
use kasten_core::Kasten;
use kasten_core::agent::{AgentOp, Session};
use kasten_core::history::Actor;

/// The fixture vault with `files` in it as another program would leave them.
fn vault(files: &[(&str, &str)]) -> (TempVault, Kasten) {
    let (t, k, _) = open();
    for (path, text) in files {
        let file = t.vault.root().join(path);
        fs::create_dir_all(file.parent().unwrap()).unwrap();
        fs::write(file, text).unwrap();
    }
    k.reindex().unwrap();
    k.commit_external().unwrap();
    (t, k)
}

fn body(t: &TempVault, path: &str) -> String {
    let text = fs::read_to_string(t.vault.root().join(path)).unwrap();
    match text.strip_prefix("---\n") {
        Some(rest) => rest.split_once("\n---\n").unwrap().1.to_owned(),
        None => text,
    }
}

/// Undoes the newest commit, and says that all is as it was before it.
fn back_to(t: &TempVault, k: &Kasten, before: &std::collections::BTreeMap<String, Vec<u8>>) {
    let newest = k.log(None, 1).unwrap().remove(0).id;
    let undone = k.undo_commit(&newest, NOW).unwrap();
    assert!(undone.conflict.is_none(), "{undone:?}");
    assert!(snapshot(t.vault.root()) == *before, "one undo, to the byte");
}

const ROME: &str = "---\ntitle: Rome\n---\nThe city.\n";

#[test]
fn a_rename_takes_the_links_by_path_along() {
    let was = "# One\n\n[Rome](rome.md), [r](<./rome.md> \"The *city*\"), [w](rome.md#the-forum) and ![e](rome.md)\r\n\
        `[Rome](rome.md)` stays, [web](https://e.org/rome.md) and ![web](https://e.org/rome.md) too, \\[no\\](nowhere.md)\n\
        ```\n[Rome](rome.md)\n```\n\n    [Rome](rome.md)\n\n[def]: rome.md 'Rome'\n[^1]: rome.md\n<a href=\"rome.md\">Rome</a>\n";
    let (t, k) = vault(&[
        ("Trips/Italy/rome.md", ROME),
        ("Trips/Italy/day.md", was),
        (
            "library/index.md",
            "[Rome](../Trips/Italy/rome.md?x=1#a) [other](../Trips/rome.md) [[Rome]]\n",
        ),
    ]);
    let before = snapshot(t.vault.root());
    let renamed = k
        .rename(&Actor::Human, "Trips/Italy/rome.md", "Roma (old) 100%", NOW)
        .unwrap();
    assert_eq!(renamed.note.meta.path, "Trips/Italy/roma-old-100.md");
    let now = was
        .replace("[Rome](rome.md), ", "[Rome](roma-old-100.md), ")
        .replace("<./rome.md>", "<./roma-old-100.md>")
        .replace("(rome.md#the-forum)", "(roma-old-100.md#the-forum)")
        .replace("![e](rome.md)", "![e](roma-old-100.md)")
        .replace("[def]: rome.md", "[def]: roma-old-100.md")
        .replace("href=\"rome.md\"", "href=\"roma-old-100.md\"");
    assert_eq!(body(&t, "Trips/Italy/day.md"), now);
    assert_eq!(
        body(&t, "library/index.md"),
        "[Rome](../Trips/Italy/roma-old-100.md?x=1#a) [other](../Trips/rome.md) [[Roma (old) 100%]]\n"
    );
    back_to(&t, &k, &before);
}

#[test]
fn a_move_keeps_the_links_to_the_page_and_those_in_it() {
    let (t, k) = vault(&[
        (
            "Trips/My Italy/rome.md",
            "---\nid: 01ROME0000000000000000000A\ntitle: Rome\n---\n[day](Day%20one.md#Lunch) [hub](<../The hub.md>) ![map](img/map%201.png) \
             [self](rome.md) [gone](gone.md) ![web](https://e.org/a.png) <img src=\"img/map%201.png\" width=\"40\">\n",
        ),
        (
            "Trips/My Italy/Day one.md",
            "---\ntitle: Day one\nparent: 01ROME0000000000000000000A\n---\n[Rome](rome.md) [hub](../The%20hub.md)\n",
        ),
        (
            "Trips/The hub.md",
            "[Rome](My%20Italy/rome.md) [d](<My Italy/Day one.md>) [d](/Trips/My%20Italy/Day%20one.md)\n",
        ),
        ("Trips/My Italy/img/map 1.png", "png"),
    ]);
    k.create_project(&Actor::Human, "Garden", None, NOW)
        .unwrap();
    let before = snapshot(t.vault.root());
    let placed = k
        .move_placed(&Actor::Human, "Trips/My Italy/rome.md", Some("garden"))
        .unwrap();
    assert!(placed.not_relinked.is_empty());
    let to = "projects/garden/pages";
    let day = placed
        .moves
        .iter()
        .find(|(from, _)| from.ends_with("Day one.md"))
        .unwrap();
    let name = day.1.rsplit('/').next().unwrap().replace(' ', "%20");
    let plain = name.replace("%20", " ");
    assert_eq!(
        body(&t, &format!("{to}/rome.md")),
        format!(
            "[day]({name}#Lunch) [hub](<../../../Trips/The hub.md>) ![map](../../../Trips/My%20Italy/img/map%201.png) \
             [self](rome.md) [gone](gone.md) ![web](https://e.org/a.png) <img src=\"../../../Trips/My%20Italy/img/map%201.png\" width=\"40\">\n"
        )
    );
    assert_eq!(
        body(&t, &day.1),
        "[Rome](rome.md) [hub](../../../Trips/The%20hub.md)\n"
    );
    assert_eq!(
        body(&t, "Trips/The hub.md"),
        format!("[Rome](../{to}/rome.md) [d](<../{to}/{plain}>) [d](/{to}/{name})\n")
    );
    back_to(&t, &k, &before);
}

/// Obsidian also writes a link by path from the vault's own folder, or by
/// the file's name alone where only one file has it.
#[test]
fn the_links_obsidian_writes_from_the_vaults_folder_or_by_name_follow() {
    let (t, k) = vault(&[
        (
            "My trips/old-rome.md",
            "---\ntitle: Old Rome\n---\nThe city.\n",
        ),
        ("Notes/two.md", "One of two.\n"),
        ("Areas/two.md", "The other.\n"),
        (
            "Journal notes/a day.md",
            "[a](My%20trips/old-rome.md) [b](old-rome.md#Lunch%20there) [c](two.md)\n",
        ),
    ]);
    let before = snapshot(t.vault.root());
    k.rename(&Actor::Human, "My trips/old-rome.md", "Ostia", NOW)
        .unwrap();
    assert_eq!(
        body(&t, "Journal notes/a day.md"),
        "[a](My%20trips/ostia.md) [b](ostia.md#Lunch%20there) [c](two.md)\n"
    );
    back_to(&t, &k, &before);
    // A move changes the one with a folder in it only.
    k.move_placed(&Actor::Human, "My trips/old-rome.md", None)
        .unwrap();
    assert_eq!(
        body(&t, "Journal notes/a day.md"),
        "[a](library/old-rome.md) [b](old-rome.md#Lunch%20there) [c](two.md)\n"
    );
}

/// A locked page is read-only for agents, so a link by path in it holds what
/// it links to in its place for them, as a wiki link does. Naming the page in
/// words does not.
#[test]
fn an_agent_cannot_move_what_a_locked_page_links_to_by_path() {
    let (_t, k) = vault(&[
        ("Trips/rome.md", ROME),
        ("Trips/oslo.md", "---\ntitle: Oslo\n---\nThe fjord.\n"),
        (
            "library/index.md",
            "---\ntitle: Index\nlocked: true\n---\n[R](../Trips/rome.md), not oslo [but](https://e.org/oslo.md)\n",
        ),
    ]);
    let refused = |path: &str| {
        let op = AgentOp::Move {
            path: path.into(),
            project: None,
        };
        match k.agent_run(&Session::start("claude-code", NOW), &op, NOW) {
            Ok(_) => false,
            Err(err) => err.to_string().contains("locked"),
        }
    };
    assert!(refused("Trips/rome.md"));
    assert!(!refused("Trips/oslo.md"));
}
