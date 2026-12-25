//! Animations and agents: a new one goes into `assets/` and onto its page or slide as one change that one undo takes
//! back; what may not be written leaves no file behind; what waits for a person writes nothing until they accept it;
//! and a change never writes over what somebody else wrote meanwhile.

use std::fs;

use kasten_core::agent::{AgentOp, ApplyOutcome, Session};
use kasten_core::animation::{self, AnimationEdit};
use kasten_core::config_keys::AgentMode;
use kasten_core::history::Actor;
use kasten_core::{Kasten, Outcome};
use serde_json::{Map, Value, json};

use crate::agent_modes::set_modes;
use crate::common::{NOW, TempVault, dev_vault};
use crate::deck_support;

const PAGE: &str = "library/welcome-to-kasten.md";
const FILE: &str = "assets/binary-search.animation.svg";
const ME: &Actor = &Actor::Human;

fn open() -> (TempVault, Kasten, Session) {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    k.start_history().unwrap();
    (t, k, Session::start("claude-code", NOW))
}

fn settings(value: Value) -> Map<String, Value> {
    value.as_object().unwrap().clone()
}

fn make(place: Option<AgentOp>) -> AgentOp {
    AgentOp::MakeAnimation {
        settings: settings(json!({ "title": "Binary search" })),
        code: "play(create(circle()));".into(),
        still: None,
        asset: FILE.into(),
        place: place.map(Box::new),
        reason: None,
    }
}

fn on_page(heading: Option<&str>) -> Option<AgentOp> {
    Some(AgentOp::Append {
        path: PAGE.into(),
        markdown: animation::markdown_for(Some(PAGE), "Binary search", FILE),
        heading: heading.map(str::to_owned),
    })
}

fn edit(k: &Kasten, code: &str) -> AgentOp {
    AgentOp::EditAnimation {
        path: FILE.into(),
        base: animation::version(&k.animation(FILE).unwrap().text).unwrap(),
        code: Some(code.into()),
        settings: None,
        still: None,
        reason: None,
    }
}

fn done(outcome: Outcome) -> Value {
    match outcome {
        Outcome::Done { result } => result,
        other => panic!("expected a done write, got {other:?}"),
    }
}

fn text(t: &TempVault, path: &str) -> String {
    fs::read_to_string(t.vault.root().join(path)).unwrap()
}

fn there(t: &TempVault, path: &str) -> bool {
    t.vault.root().join(path).exists()
}

fn commits(k: &Kasten) -> usize {
    k.log(None, 1000).unwrap().len()
}

/// The app draws the animation some time after an agent wrote it.
fn draw(k: &Kasten) {
    let file = animation::read(&k.animation(FILE).unwrap().text).unwrap();
    let of = animation::drawn_from(&file.code, &file.settings);
    let change = AnimationEdit {
        still: Some("<circle r=\"9\"/>".into()),
        settings: Some(settings(
            json!({ "still": { "of": of, "step": 0, "time": 1 }, "steps": [], "description": "A ball" }),
        )),
        ..AnimationEdit::default()
    };
    k.edit_animation(ME, FILE, &change, None, NOW).unwrap();
}

#[test]
fn a_new_one_under_a_heading_is_one_commit_and_one_undo() {
    let (t, k, s) = open();
    fs::write(
        t.vault.root().join(PAGE),
        "---\ntitle: Search\nodd: [1,  2]\n---\n# One\n\nWords.\n\n# Two\n\nMore.\n",
    )
    .unwrap();
    k.commit_edits().unwrap();
    let (before, page) = (commits(&k), text(&t, PAGE));

    let told = done(k.agent_run(&s, &make(on_page(Some("One"))), NOW).unwrap());
    assert_eq!(told["path"], FILE);
    assert_eq!(told["in"], PAGE);
    assert_eq!(told["drawn"], false);
    assert_eq!(told["markdown"], format!("![Binary search](/{FILE})"));
    let now = text(&t, PAGE);
    let at = now.find(FILE).unwrap();
    assert!(at > now.find("Words.").unwrap() && at < now.find("# Two").unwrap());
    assert!(now.contains("odd: [1,  2]"));
    assert!(there(&t, FILE));
    let log = k.log(None, 1000).unwrap();
    let mine: Vec<_> = log.iter().filter(|c| c.agent).collect();
    assert_eq!(mine.len(), 1, "one change is one commit");
    assert!(commits(&k) > before);

    // The app draws it later. That is no edit in the way of the undo.
    draw(&k);
    let undone = k.undo_session(&s.id, NOW).unwrap();
    assert_eq!(undone.conflict, None);
    assert!(!there(&t, FILE) && !there(&t, "assets/.meta/binary-search.animation.svg.json"));
    let body = |text: &str| text.split_once("# One").unwrap().1.to_owned();
    assert_eq!(body(&text(&t, PAGE)), body(&page));
}

#[test]
fn an_undo_does_not_take_what_a_person_wrote_in_it() {
    let (t, k, s) = open();
    done(k.agent_run(&s, &make(None), NOW).unwrap());
    draw(&k);
    let mine = AnimationEdit {
        code: Some("play(create(rect()));".into()),
        ..AnimationEdit::default()
    };
    k.edit_animation(ME, FILE, &mine, None, NOW).unwrap();
    assert!(k.undo_session(&s.id, NOW).unwrap().conflict.is_some());
    assert!(text(&t, FILE).contains("rect()"));
}

#[test]
fn a_taken_name_is_numbered_and_the_page_says_the_real_one() {
    let (t, k, s) = open();
    done(k.agent_run(&s, &make(None), NOW).unwrap());
    let mut op = make(on_page(None));
    if let AgentOp::MakeAnimation { code, .. } = &mut op {
        *code = "play(create(rect()));".into();
    }
    let told = done(k.agent_run(&s, &op, NOW).unwrap());
    assert_eq!(told["path"], "assets/binary-search-2.animation.svg");
    let page = text(&t, PAGE);
    assert!(page.contains("(../assets/binary-search-2.animation.svg)") && !page.contains(FILE));
}

#[test]
fn a_batch_says_the_name_a_file_got_at_once_and_held_back() {
    let (t, k, s) = open();
    done(k.agent_run(&s, &make(None), NOW).unwrap());
    let mut new = make(None);
    if let AgentOp::MakeAnimation { code, .. } = &mut new {
        *code = "play(create(rect()));".into();
    }
    let batch = AgentOp::Batch {
        ops: vec![
            new,
            AgentOp::Append {
                path: PAGE.into(),
                markdown: format!("![Search](/{FILE})"),
                heading: None,
            },
        ],
        reason: None,
    };
    let second = "(/assets/binary-search-2.animation.svg)";
    let mut set = k.begin_changes(&s, NOW);
    k.stage(&mut set, &s, &batch, NOW).unwrap();
    let k = &k;
    k.apply_changes(&set, "owner", NOW).unwrap();
    let page = text(&t, PAGE);
    assert!(
        page.contains(second) && !page.contains(&format!("(/{FILE})")),
        "{page}"
    );
    k.undo_session(&s.id, NOW).unwrap();
    assert!(!text(&t, PAGE).contains("animation.svg"));

    let s = Session::start("claude-code", NOW);
    done(k.agent_run(&s, &make(None), NOW).unwrap());
    done(k.agent_run(&s, &batch, NOW).unwrap());
    let page = text(&t, PAGE);
    assert!(
        page.contains(second) && !page.contains(&format!("(/{FILE})")),
        "{page}"
    );
}

#[test]
fn what_may_not_be_written_leaves_no_file_behind() {
    let (t, k, s) = open();
    let page = text(&t, PAGE);
    let before = commits(&k);
    // A heading that is not there.
    assert!(
        k.agent_run(&s, &make(on_page(Some("Nowhere"))), NOW)
            .is_err()
    );
    // A place that is no place, and one that does not show it.
    let trash = AgentOp::Trash {
        path: PAGE.into(),
        reason: None,
    };
    assert!(k.agent_run(&s, &make(Some(trash)), NOW).is_err());
    let other = AgentOp::Append {
        path: PAGE.into(),
        markdown: "Hi".into(),
        heading: None,
    };
    assert!(k.agent_run(&s, &make(Some(other)), NOW).is_err());
    // A hidden folder.
    let hidden = AgentOp::Append {
        path: "templates/meeting.md".into(),
        markdown: format!("![]({FILE})"),
        heading: None,
    };
    assert!(k.agent_run(&s, &make(Some(hidden)), NOW).is_err());
    // A path out of assets/.
    let mut out = make(None);
    if let AgentOp::MakeAnimation { asset, .. } = &mut out {
        *asset = "assets/../x.animation.svg".into();
    }
    assert!(k.agent_run(&s, &out, NOW).is_err());
    // More than one write may hold.
    let mut long = make(on_page(None));
    if let AgentOp::MakeAnimation { code, .. } = &mut long {
        *code = "x".repeat(k.config().guardrails.max_write_bytes as usize + 1);
    }
    assert!(k.agent_run(&s, &long, NOW).is_err());
    assert!(!there(&t, FILE) && text(&t, PAGE) == page && commits(&k) == before);

    // A locked page.
    fs::write(
        t.vault.root().join(PAGE),
        "---\ntitle: W\nlocked: true\n---\nMine.\n",
    )
    .unwrap();
    let why = k
        .agent_run(&s, &make(on_page(None)), NOW)
        .unwrap_err()
        .to_string();
    assert!(why.contains("locked"), "{why}");
    assert!(!there(&t, FILE));
}

#[test]
fn a_locked_page_keeps_the_animation_it_shows() {
    let (t, k, s) = open();
    done(k.agent_run(&s, &make(None), NOW).unwrap());
    fs::write(
        t.vault.root().join(PAGE),
        format!("---\ntitle: W\nlocked: true\n---\n![](../{FILE})\n"),
    )
    .unwrap();
    let before = text(&t, FILE);
    let why = k
        .agent_run(&s, &edit(&k, "wait(2);"), NOW)
        .unwrap_err()
        .to_string();
    assert!(why.contains("locked"), "{why}");
    assert_eq!(text(&t, FILE), before);
}

#[test]
fn a_change_keeps_the_rest_and_refuses_a_file_somebody_wrote_in_since() {
    let (t, k, s) = open();
    done(k.agent_run(&s, &make(None), NOW).unwrap());
    let read = edit(&k, "wait(2);");
    // A picture drawn since the agent read it is no reason to refuse...
    let undescribed = AnimationEdit {
        still: Some("<circle r=\"9\"/>".into()),
        ..AnimationEdit::default()
    };
    k.edit_animation(ME, FILE, &undescribed, None, NOW).unwrap();
    let told = done(k.agent_run(&s, &read, NOW).unwrap());
    assert_eq!(told["changed"], true);
    assert_eq!(animation::read(&text(&t, FILE)).unwrap().code, "wait(2);");
    // ... and what a person wrote is.
    let late = edit(&k, "wait(3);");
    let mine = AnimationEdit {
        settings: Some(settings(json!({ "title": "Mine" }))),
        ..AnimationEdit::default()
    };
    k.edit_animation(ME, FILE, &mine, None, NOW).unwrap();
    let before = text(&t, FILE);
    assert!(k.agent_run(&s, &late, NOW).is_err());
    assert_eq!(text(&t, FILE), before);
}

#[test]
fn what_waits_for_a_person_is_not_in_assets_until_they_accept_it() {
    let (t, k, s) = open();
    set_modes(&k, AgentMode::Review, &[]);
    let page = text(&t, PAGE);
    let Outcome::PendingReview { proposal, .. } =
        k.agent_run(&s, &make(on_page(None)), NOW).unwrap()
    else {
        panic!("it waits")
    };
    assert!(!there(&t, FILE) && text(&t, PAGE) == page);
    let shown = &k.proposals().unwrap()[0];
    assert!(
        shown
            .diff
            .starts_with("Make the animation “Binary search” and put it at the end of “")
    );
    assert_eq!(shown.after.as_deref(), Some("play(create(circle()));"));

    k.accept_proposal(&proposal, "owner", NOW).unwrap();
    assert!(there(&t, FILE) && text(&t, PAGE).contains(FILE));
    let Outcome::PendingReview { proposal, .. } =
        k.agent_run(&s, &edit(&k, "wait(2);"), NOW).unwrap()
    else {
        panic!("a change waits too")
    };
    draw(&k);
    let before = text(&t, FILE);
    // The drawing filled in a description, which the agent has not seen.
    assert!(k.accept_proposal(&proposal, "owner", NOW).is_err());
    assert_eq!(text(&t, FILE), before);
}

#[test]
fn a_change_is_held_to_the_mode_of_the_project_that_shows_it() {
    let (t, k, s) = open();
    let page = "projects/note-taking-study/pages/report-draft.md";
    set_modes(
        &k,
        AgentMode::Autonomous,
        &[("note-taking-study", AgentMode::Review)],
    );
    done(k.agent_run(&s, &make(None), NOW).unwrap());
    let change = edit(&k, "wait(2);");
    let mut draft = text(&t, page);
    draft.push_str(&format!("\n![](/{FILE})\n"));
    fs::write(t.vault.root().join(page), draft).unwrap();
    let outcome = k.agent_run(&s, &change, NOW).unwrap();
    assert!(
        matches!(outcome, Outcome::PendingReview { .. }),
        "{outcome:?}"
    );
}

#[test]
fn a_chat_that_previews_holds_it_with_its_page_and_can_change_it_again() {
    let (t, k, s) = open();
    let page = text(&t, PAGE);
    let mut set = k.begin_changes(&s, NOW);
    let outcome = k.stage(&mut set, &s, &make(on_page(None)), NOW).unwrap();
    assert!(matches!(outcome, Outcome::Staged { .. }), "{outcome:?}");
    let held = k.animation_in(&set, FILE).unwrap();
    let change = AgentOp::EditAnimation {
        path: FILE.into(),
        base: animation::version(&held.text).unwrap(),
        code: Some("wait(2);".into()),
        settings: None,
        still: None,
        reason: None,
    };
    k.stage(&mut set, &s, &change, NOW).unwrap();
    assert!(!there(&t, FILE) && text(&t, PAGE) == page);
    assert_eq!(
        k.new_animation_path("Binary search", Some(&set)).unwrap(),
        "assets/binary-search-2.animation.svg"
    );

    // Somebody takes the name meanwhile: planned again, both steps stand.
    let (mut again, dropped) = k.rebase_changes(&set, NOW).unwrap();
    assert!(dropped.is_empty(), "{dropped:?}");
    assert_eq!(again.assets.len(), 1);
    let applied = k.apply_changes(&again, "owner", NOW).unwrap();
    assert!(
        matches!(applied, ApplyOutcome::Applied { .. }),
        "{applied:?}"
    );
    assert_eq!(animation::read(&text(&t, FILE)).unwrap().code, "wait(2);");
    assert!(text(&t, PAGE).contains(&format!("(../{FILE})")));

    // A change to one the vault has.
    again = k.begin_changes(&s, NOW);
    k.stage(&mut again, &s, &edit(&k, "wait(4);"), NOW).unwrap();
    assert!(text(&t, FILE).contains("wait(2);"));
    draw_without_words(&k);
    let applied = k.apply_changes(&again, "owner", NOW).unwrap();
    assert!(
        matches!(applied, ApplyOutcome::Applied { .. }),
        "{applied:?}"
    );
    assert!(text(&t, FILE).contains("wait(4);"));
    assert!(k.undo_session(&s.id, NOW).unwrap().conflict.is_none());
    assert!(!there(&t, FILE));
}

fn draw_without_words(k: &Kasten) {
    let change = AnimationEdit {
        still: Some("<circle r=\"9\"/>".into()),
        settings: Some(settings(json!({ "steps": [] }))),
        ..AnimationEdit::default()
    };
    k.edit_animation(ME, FILE, &change, None, NOW).unwrap();
}

#[test]
fn one_on_a_slide_is_one_change_with_the_deck() {
    let (t, k, s, deck, base) = deck_support::open();
    let mut new: Value = serde_json::from_str(&base).unwrap();
    new["slides"][0]["elements"]
        .as_array_mut()
        .unwrap()
        .push(json!({
            "id": "e-pic", "type": "image", "src": FILE, "x": 10, "y": 10, "w": 320, "h": 180,
        }));
    let new = format!("{}\n", serde_json::to_string_pretty(&new).unwrap());
    let place = deck_support::edit(&deck, &base, &new);
    let told = done(k.agent_run(&s, &make(Some(place)), NOW).unwrap());
    assert_eq!(told["in"], deck.as_str());
    assert!(text(&t, &deck).contains(FILE));
    assert!(k.undo_session(&s.id, NOW).unwrap().conflict.is_none());
    assert_eq!(text(&t, &deck), base);
    assert!(!there(&t, FILE));
}

#[test]
fn an_agent_makes_no_more_of_them_than_pictures() {
    let (t, k, s) = open();
    let most = k.config().guardrails.max_assets_per_session_10min;
    let mut made = 0;
    let refused = (0..most + 1).find_map(|n| {
        let mut op = make(None);
        if let AgentOp::MakeAnimation { code, .. } = &mut op {
            *code = format!("wait({n});");
        }
        let run = k.agent_run(&s, &op, NOW);
        made += u32::from(run.is_ok());
        run.err()
    });
    assert!(refused.is_some());
    assert_eq!(made, most);
    let kept = k
        .animations()
        .iter()
        .filter(|a| a.title == "Binary search")
        .count();
    assert_eq!(kept as u32, most);
    drop(t);
}
