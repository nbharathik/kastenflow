//! Answers to comments and corrections: both are in the page's comments file
//! in a shape a version that knows neither reads and keeps.

use std::fs;

use super::{agent, at, later, open, page, say, sidecar};
use crate::common::NOW;
use kasten_core::comments::NewComment;
use kasten_core::history::Actor;

const HUMAN: Actor = Actor::Human;

#[test]
fn an_answer_stands_where_its_comment_does_and_undo_takes_it_back() {
    let (t, k) = open();
    let p = page(&k, "Trip plan");
    let path = &p.meta.path;
    let mut new = NewComment {
        anchor: at("Method", 1),
        text: "Enough for crops?".to_owned(),
    };
    new.anchor.quote = Some("perceptual hash".to_owned());
    let asked = k.add_comment(&agent(), path, &new, NOW).unwrap();
    let before = fs::read_to_string(t.vault.root().join(sidecar(&p))).unwrap();

    let answer = k
        .reply_comment(&HUMAN, path, &asked.id, " Yes, tested. ", later(1))
        .unwrap();
    assert_eq!(answer.text, "Yes, tested.");
    assert_eq!(answer.author, "you");
    assert_eq!(answer.anchor, asked.anchor);
    assert_eq!(answer.reply_to.as_deref(), Some(asked.id.as_str()));
    // An answer to the answer is one more to the same comment.
    let second = k
        .reply_comment(&agent(), path, &answer.id, "Thanks", later(2))
        .unwrap();
    assert_eq!(second.reply_to.as_deref(), Some(asked.id.as_str()));

    // An ordinary entry with one more key, and the page is not touched.
    let text = fs::read_to_string(t.vault.root().join(sidecar(&p))).unwrap();
    assert!(
        text.contains(&format!("\"replyTo\": \"{}\"", asked.id)),
        "{text}"
    );
    assert_eq!(k.read(path).unwrap().text, p.text);

    // Each is one undo, the newest first.
    let answered: Vec<String> = k
        .log(None, 10)
        .unwrap()
        .into_iter()
        .filter(|c| c.summary == "comment: Trip plan (answered)")
        .map(|c| c.id)
        .collect();
    assert_eq!(answered.len(), 2);
    for commit in answered {
        k.undo_commit(&commit, later(3)).unwrap();
    }
    assert_eq!(
        fs::read_to_string(t.vault.root().join(sidecar(&p))).unwrap(),
        before
    );
}

#[test]
fn what_cannot_be_answered_is_refused_and_writes_nothing() {
    let (t, k) = open();
    let p = page(&k, "Trip plan");
    let c = say(&k, &p.meta.path, "Check this");
    let file = t.vault.root().join(sidecar(&p));
    let before = fs::read_to_string(&file).unwrap();
    for (to, text) in [("c-nope", "Yes"), (c.id.as_str(), "  ")] {
        assert!(
            k.reply_comment(&HUMAN, &p.meta.path, to, text, later(1))
                .is_err()
        );
    }
    assert_eq!(fs::read_to_string(&file).unwrap(), before);
}

#[test]
fn only_its_author_corrects_a_comment_and_history_keeps_the_old_words() {
    let (t, k) = open();
    let p = page(&k, "Trip plan");
    let path = &p.meta.path;
    let file = t.vault.root().join(sidecar(&p));
    let mine = say(&k, path, "Chek this");
    let before = fs::read_to_string(&file).unwrap();
    assert!(mine.edited.is_none());

    let fixed = k
        .edit_comment(&HUMAN, path, &mine.id, "Check this", later(1))
        .unwrap();
    assert_eq!(fixed.text, "Check this");
    assert!(fixed.edited.is_some());
    assert_eq!(fixed.created, mine.created);
    let commit = k.log(None, 1).unwrap()[0].clone();
    assert_eq!(commit.summary, "comment: Trip plan (corrected)");
    // The same words again write nothing.
    k.edit_comment(&HUMAN, path, &mine.id, "Check this ", later(2))
        .unwrap();
    assert_eq!(k.log(None, 1).unwrap()[0].id, commit.id);
    k.undo_commit(&commit.id, later(3)).unwrap();
    assert_eq!(fs::read_to_string(&file).unwrap(), before);

    // Nobody changes what another said, an agent's words by a person included.
    assert!(
        k.edit_comment(&agent(), path, &mine.id, "Fine as it is", later(4))
            .is_err()
    );
    let said = k
        .reply_comment(&agent(), path, &mine.id, "Done", later(5))
        .unwrap();
    assert!(
        k.edit_comment(&HUMAN, path, &said.id, "Not done", later(6))
            .is_err()
    );
    let own = k
        .edit_comment(&agent(), path, &said.id, "Done twice", later(7))
        .unwrap();
    assert_eq!(own.author, "agent:claude-code");
}

#[test]
fn a_comment_is_settled_and_moved_with_its_answers() {
    let (_t, k) = open();
    let p = page(&k, "Trip plan");
    let path = &p.meta.path;
    let c = say(&k, path, "Check this");
    let other = say(&k, path, "And this");
    let answer = k
        .reply_comment(&HUMAN, path, &c.id, "Done", later(1))
        .unwrap();
    assert_eq!(k.open_comments(path).unwrap().len(), 3);
    // Settling an answer settles what it answers.
    let done = k
        .resolve_comment(&HUMAN, path, &answer.id, true, later(2))
        .unwrap();
    assert_eq!(done.id, c.id);
    let open = k.open_comments(path).unwrap();
    assert_eq!(open.len(), 1);
    assert_eq!(open[0].id, other.id);

    let to = at("Results", 2);
    k.reanchor_comment(&HUMAN, path, &c.id, &to, later(3))
        .unwrap();
    let placed: Vec<bool> = k
        .comments(path)
        .unwrap()
        .iter()
        .map(|c| c.anchor == to)
        .collect();
    assert_eq!(placed, [true, false, true]);
}

#[test]
fn a_file_from_elsewhere_keeps_every_other_byte() {
    let (t, k) = open();
    let p = page(&k, "Trip plan");
    let file = t.vault.root().join(sidecar(&p));
    let first = r#"    {"id": "c-a", "anchor": {"section": "A", "nth": 1, "future": 1}, "text": "hand written", "author": "you", "extra": "kept"}"#;
    let ring = r#"    {"id": "c-b", "anchor": {"section": "", "nth": 1}, "text": "answers itself", "author": "you", "replyTo": "c-b"},
    {"id": "c-c", "anchor": {"section": "", "nth": 1}, "text": "to one that is gone", "author": "you", "replyTo": "c-gone"}"#;
    let old = format!(
        "{{\n  \"format\": \"kasten-comments\",\n  \"zzz\": {{\"keep\": true}},\n  \"comments\": [\n{first},\n{ring}\n  ]\n}}\n"
    );
    fs::write(&file, &old).unwrap();

    let answer = k
        .reply_comment(&HUMAN, &p.meta.path, "c-a", "Yes", NOW)
        .unwrap();
    let text = fs::read_to_string(&file).unwrap();
    let line = text.lines().find(|l| l.contains(&answer.id)).unwrap();
    // The place is taken over as it is, with what this version does not know in it.
    assert!(line.contains("\"future\": 1"), "{line}");
    assert_eq!(text.replace(&format!(",\n{line}"), ""), old);

    // An answer whose comment is gone, or that goes in a circle, is one of its own.
    for id in ["c-b", "c-c"] {
        let done = k
            .resolve_comment(&HUMAN, &p.meta.path, id, true, later(1))
            .unwrap();
        assert_eq!(done.id, id);
    }
    assert_eq!(k.open_comments(&p.meta.path).unwrap().len(), 2);
}
