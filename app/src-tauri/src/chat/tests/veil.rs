//! Hidden from AI: nothing the app itself sends to a model holds the text, the
//! name or the path of a page the person hid, whatever it was attached as.

use std::sync::atomic::AtomicBool;
use std::sync::{Arc, Mutex};

use kasten_core::Instant;
use kasten_core::agent::Session;
use kasten_core::history::Actor;
use serde_json::json;

use super::turns::{request, turn};
use super::{Fake, Seen, Step, Vault, block_on, vault};
use crate::chat::actions::catalog;
use crate::chat::actions::context::{self as actions, Input};
use crate::chat::context::{Excerpt, TextAttachment, expand, message_with};
use crate::chat::model::{Message, Stop, complete};
use crate::chat::prompt::{self, Blocks};
use crate::chat::selection::{Selection, Source};
use crate::chat::threads::{self, Chats};
use crate::chat::veil;
use crate::chat::write::{WriteAction, WriteRequest, skills_for_pages, write, write_with};
use crate::chat::{ContextChip, EventKind};

pub(super) const CARD: &str = "projects/photo-organiser/cards/duplicate-score-for-photos.md";
pub(super) const TITLE: &str = "Duplicate score for photos";
pub(super) const ROADMAP: &str = "projects/photo-organiser/pages/photo-organiser-roadmap.md";
const BOARD: &str = "projects/photo-organiser/boards/brainstorm.canvas";
const DECK: &str = "library/tool-use-in-language-models.deck";
/// Words that stand only in the hidden card.
pub(super) const WORDS: &str = "zebra-crossing-secret";

pub(super) fn hide(v: &Vault, path: &str) {
    v.kasten
        .set_hidden_from_ai(&Actor::Human, path, Some(true), Instant::now())
        .unwrap();
}

/// The dev vault, with `WORDS` in the card.
pub(super) fn with_words() -> Vault {
    let v = vault();
    let file = v.dir.join(CARD);
    let text = std::fs::read_to_string(&file).unwrap();
    std::fs::write(&file, format!("{text}\nAlso: {WORDS}.\n")).unwrap();
    v.kasten.reindex().unwrap();
    assert!(v.kasten.read(CARD).unwrap().text.contains(WORDS));
    v
}

pub(super) fn silent(text: &str) {
    for secret in [WORDS, TITLE, "duplicate-score-for-photos"] {
        assert!(!text.contains(secret), "“{secret}” went out in {text}");
    }
}

pub(super) fn chip(kind: &str, refs: &[&str]) -> ContextChip {
    ContextChip {
        kind: kind.to_owned(),
        label: String::new(),
        refs: refs.iter().map(|r| (*r).to_owned()).collect(),
        ..Default::default()
    }
}

fn passage(path: &str, id: Option<&str>) -> ContextChip {
    ContextChip {
        selection: Some(Selection {
            source: Source {
                kind: "page".to_owned(),
                path: path.to_owned(),
                id: id.map(str::to_owned),
            },
            text: format!("A passage with {WORDS}"),
            ..Selection::default()
        }),
        ..chip("selection", &[])
    }
}

/// The context block of `chips`, as it leaves this computer.
fn block(v: &Vault, chips: &[ContextChip]) -> String {
    let session = Session::start("kasten-chat", Instant::now());
    let kept = Message::User(expand(&v.kasten, &session, chips));
    let sent = veil::outgoing(&v.kasten.veil(), &[kept]);
    sent[0].user_text().unwrap().to_owned()
}

/// Every kind of chip the block knows, naming the card, and what a hidden one comes to.
#[test]
fn a_hidden_page_is_not_sent_as_any_kind_of_chip() {
    let v = with_words();
    let id = v.kasten.read(CARD).unwrap().meta.id.unwrap();
    hide(&v, CARD);
    let kinds = super::veil_guard::kinds();
    assert!(kinds.len() >= 11, "{kinds:?}");
    for kind in &kinds {
        if ["tag", "search", "selection"].contains(&kind.as_str()) {
            continue;
        }
        let text = block(&v, &[chip(kind, &[CARD, "s1"])]);
        silent(&text);
        assert!(text.contains(veil::NOT_SENT), "{kind}: {text}");
    }
    for selection in [
        passage(CARD, None),
        passage("library/moved.md", Some(&id)),
        passage("", None),
    ] {
        let text = block(&v, &[selection]);
        silent(&text);
        assert!(text.contains(veil::NOT_SENT), "{text}");
    }
    // A kind nobody has thought of yet is looked at too.
    assert!(block(&v, &[chip("hologram", &[CARD])]).contains(veil::NOT_SENT));
}

#[test]
fn lists_and_boards_leave_the_hidden_page_out_and_the_rest_still_goes() {
    let v = with_words();
    hide(&v, CARD);
    let search = block(&v, &[chip("search", &["duplicate"])]);
    silent(&search);
    silent(&block(&v, &[chip("search", &[WORDS])]).replace(WORDS, ""));
    silent(&block(&v, &[chip("tag", &["idea"])]));
    let board = block(&v, &[chip("board", &[BOARD])]);
    silent(&board);
    assert!(
        board.contains("burst shots") && !board.contains("formalised in"),
        "{board}"
    );
    let cards = block(
        &v,
        &[chip(
            "cards",
            &[
                CARD,
                "projects/photo-organiser/cards/duplicate-score-sketch.md",
            ],
        )],
    );
    silent(&cards);
    assert!(
        cards.contains(veil::NOT_SENT) && cards.contains("sketch"),
        "{cards}"
    );
}

#[test]
fn a_hidden_deck_pdf_folder_and_attachment_are_not_sent() {
    let v = with_words();
    hide(&v, DECK);
    std::fs::create_dir_all(v.dir.join("library/papers")).unwrap();
    std::fs::write(v.dir.join("library/papers/results.pdf"), "%PDF-1.4").unwrap();
    hide(&v, "library/papers");
    for deck in [chip("deck", &[DECK]), chip("slide", &[DECK, "s1"])] {
        assert!(block(&v, &[deck]).contains(veil::NOT_SENT));
    }
    let pdf = "library/papers/results.pdf";
    let excerpts = [Excerpt {
        source: pdf.to_owned(),
        page: 2,
        text: WORDS.to_owned(),
    }];
    let session = Session::start("kasten-chat", Instant::now());
    let file = TextAttachment {
        name: "tool-use-in-language-models.deck".to_owned(),
        text: WORDS.to_owned(),
    };
    let text = message_with(
        &v.kasten,
        &session,
        &[chip("pdf", &[pdf, "pages:2"])],
        &excerpts,
        &[file],
        "Why?",
    );
    assert!(
        !text.contains(WORDS) && !text.contains("results.pdf"),
        "{text}"
    );
    assert_eq!(text.matches(veil::NOT_SENT).count(), 2, "{text}");
}

/// The link to the hidden card, as an AI reads it.
fn stand_in(v: &Vault) -> String {
    v.kasten.veil().clean_text(&format!("[[{TITLE}]]"), false)
}

#[test]
fn the_model_reads_no_name_and_the_person_reads_them_all() {
    let v = with_words();
    hide(&v, CARD);
    let link = stand_in(&v);
    let model = Fake::new(vec![Step::Reply(
        format!("Look at {link}, then at hidden page 77.").leak(),
        vec![],
        Stop::End,
    )]);
    let (chats, seen) = (Chats::default(), Seen::new());
    let mut asked = request("c1", "What is in Duplicate score for photos?");
    asked.context = vec![
        chip("note", &[ROADMAP]),
        ContextChip {
            label: TITLE.to_owned(),
            ..chip("note", &[CARD])
        },
    ];
    turn(&chats, &v, &model, &seen, asked);
    let sent = format!("{:?}", model.sent());
    silent(&sent);
    assert!(sent.contains("[[hidden page"), "{sent}");
    // The stand-in comes back as the link it stands for; a number nobody gave out stays.
    let said = seen.text();
    assert!(
        said.starts_with(&format!("Look at [[{TITLE}")) || said.contains(TITLE),
        "{said}"
    );
    assert!(said.ends_with("hidden page 77."), "{said}");
    let notices = seen.of(EventKind::Notice);
    assert_eq!(notices.len(), 1);
    assert_eq!(
        notices[0].text.as_deref(),
        Some("“Duplicate score for photos” is hidden from AI, so it was not sent.")
    );
    assert_eq!(notices[0].code.as_deref(), Some("hidden"));
    assert_eq!(notices[0].withheld.as_deref(), Some(&[CARD.to_owned()][..]));
}

#[test]
fn what_a_reading_tool_told_the_model_is_kept_for_the_person() {
    let v = with_words();
    let call = |name: &'static str, args: serde_json::Value| {
        Step::Reply("", vec![(name, args)], Stop::Tools)
    };
    let model = Fake::new(vec![
        call("search", json!({ "query": "duplicate score" })),
        call("append", json!({ "note": ROADMAP, "markdown": "More" })),
        Step::Reply("Done.", vec![], Stop::End),
    ]);
    let seen = Seen::new();
    turn(&Chats::default(), &v, &model, &seen, request("c1", "Look"));
    let results: Vec<_> = seen
        .of(EventKind::ToolResult)
        .into_iter()
        .filter_map(|e| e.result)
        .collect();
    assert!(results[0].seen.contains(&CARD.to_owned()), "{results:?}");
    // A change tells the model nothing it did not know.
    assert_eq!(results[1].seen, Vec::<String>::new());
}

#[test]
fn nothing_goes_when_the_words_quote_a_hidden_page_or_all_of_it_is_hidden() {
    let v = with_words();
    hide(&v, CARD);
    let send = |change: fn(&mut crate::chat::ChatRequest)| {
        let mut asked = request("c1", "About this:");
        change(&mut asked);
        let model = Fake::new(vec![]);
        let refused = threads::send(
            &Chats::default(),
            Arc::clone(&v.kasten),
            Seen::new(),
            Arc::clone(&model),
            asked,
        );
        assert!(model.sent().is_empty());
        refused.err().unwrap()
    };
    assert!(send(|r| r.from = vec![CARD.to_owned()]).contains("hidden from AI"));
    let bare = send(|r| {
        r.text = String::new();
        r.context = vec![chip("note", &[CARD])];
    });
    assert!(bare.contains("nothing to send"), "{bare}");
}

fn write_request(from: &[&str]) -> WriteRequest {
    serde_json::from_value(json!({
        "id": "w", "provider": "p", "action": "explain", "title": "Roadmap",
        "selection": format!("See [[{TITLE}]]"), "before": "", "after": "", "from": from,
    }))
    .unwrap()
}

#[test]
fn the_editor_sends_no_text_of_a_hidden_page_nor_text_that_does_not_say_where_it_is_from() {
    let v = with_words();
    let ask = |request: &WriteRequest, model: &Arc<Fake>| {
        let said = Mutex::new(String::new());
        let piece = |text: &str| said.lock().unwrap().push_str(text);
        let done = block_on(write(
            model,
            &v.kasten,
            request,
            "",
            &piece,
            &AtomicBool::new(false),
        ));
        done.map(|written| (written.text, said.lock().unwrap().clone()))
    };
    // With nothing hidden, everything is as it was.
    assert!(ask(&write_request(&[]), &Fake::new(vec![])).is_ok());
    hide(&v, CARD);
    let link = stand_in(&v);
    let model = Fake::new(vec![Step::Reply(
        format!("It points at {link}.").leak(),
        vec![],
        Stop::End,
    )]);
    assert!(
        ask(&write_request(&[CARD]), &model)
            .unwrap_err()
            .contains("hidden from AI")
    );
    assert!(
        ask(&write_request(&[]), &model)
            .unwrap_err()
            .contains("which page")
    );
    assert_eq!(WriteAction::Explain, write_request(&[]).action);
    assert!(model.sent().is_empty());
    let (text, streamed) = ask(&write_request(&[ROADMAP]), &model).unwrap();
    silent(&format!("{:?}", model.sent()));
    assert_eq!(text, format!("It points at [[{TITLE}]]."));
    assert_eq!(streamed, text);
}

#[test]
fn a_hidden_skill_is_not_followed_and_a_shown_one_names_no_hidden_page() {
    let v = with_words();
    let skill = |name: &str, title: &str, body: &str| {
        let text = format!(
            "---\nid: 01SK111{name}0000000000000000\ntype: page\ntitle: {title}\ntags: [skill]\ncreated: 2026-09-23\nstatus: active\n---\n{body}\n"
        );
        std::fs::write(v.dir.join(format!("library/skill-{name}.md")), text).unwrap();
    };
    skill("AAA", "Quiet manner", &format!("Write {WORDS} always."));
    skill(
        "BBB",
        &format!("As in {TITLE}"),
        &format!("Write as in [[{TITLE}]]."),
    );
    v.kasten.reindex().unwrap();
    let all = skills_for_pages(&v.kasten);
    assert!(all.contains(WORDS) && all.contains(TITLE), "{all}");
    hide(&v, "library/skill-AAA.md");
    hide(&v, CARD);
    let skills = skills_for_pages(&v.kasten);
    assert!(!skills.contains(WORDS), "{skills}");
    let model = Fake::new(vec![]);
    block_on(write_with(
        &model,
        &v.kasten,
        &skills,
        "Hello".to_owned(),
        &|_| {},
        &AtomicBool::new(false),
    ))
    .unwrap();
    let sent = model.systems().concat();
    silent(&sent);
    assert!(sent.contains("Write as in [[hidden page "), "{sent}");
    let prompt = prompt::system(&v.kasten, "2026-09-24", Blocks::default());
    silent(&prompt);
    assert!(!prompt.contains("Quiet manner"), "{prompt}");
    assert!(prompt.contains("“As in hidden page"), "{prompt}");
}

#[test]
fn an_action_reads_the_vault_as_an_ai_does() {
    let v = with_words();
    let action = catalog::built_in()
        .into_iter()
        .find(|a| a.slug == "draft-project-update")
        .unwrap();
    let session = Session::start("kasten-chat", Instant::now());
    let run = |input: &Input| actions::prompt(&v.kasten, &session, &action, input, "");
    let input = Input {
        project: Some("photo-organiser".to_owned()),
        ..Input::default()
    };
    assert!(run(&input).unwrap().contains(TITLE));
    hide(&v, CARD);
    let text = run(&input).unwrap();
    assert!(text.contains("roadmap") && !text.contains(CARD), "{text}");
    let selected = |from: &str| Input {
        selection: WORDS.to_owned(),
        from: vec![from.to_owned()],
        ..input.clone()
    };
    assert!(run(&selected(CARD)).unwrap_err().contains("hidden from AI"));
    assert!(run(&selected("")).unwrap_err().contains("which page"));
    let chips = Input {
        context: vec![chip("note", &[CARD])],
        ..input.clone()
    };
    assert!(run(&chips).unwrap_err().contains("hidden from AI"));
    // A hidden project is as good as none.
    hide(&v, "projects/photo-organiser/_project.md");
    assert!(run(&input).unwrap_err().contains("belongs to a project"));
}

#[test]
fn an_action_whose_page_is_hidden_is_not_offered() {
    let v = vault();
    let folder = v.dir.join("templates/ai");
    std::fs::create_dir_all(&folder).unwrap();
    std::fs::write(
        folder.join("mine.md"),
        "---\ntype: ai-action\ntitle: Mine\nhidden_from_ai: true\n---\nDo it.\n",
    )
    .unwrap();
    v.kasten.reindex().unwrap();
    let catalog = catalog::load(&v.kasten).unwrap();
    assert!(catalog.find("mine").is_none());
    assert!(
        catalog
            .problems
            .iter()
            .any(|p| p.message.contains("hidden from AI"))
    );
}

#[test]
fn one_shot_questions_and_pictures_go_the_same_way() {
    let v = with_words();
    hide(&v, CARD);
    let model = Fake::new(vec![]);
    block_on(complete(
        &model,
        &v.kasten,
        "system",
        &format!("Read [[{TITLE}]] and {CARD}"),
    ))
    .unwrap();
    silent(&format!("{:?}", model.sent()));
    let picture = |name: &str| crate::chat::model::Image {
        id: String::new(),
        name: name.to_owned(),
        mime: "image/png".to_owned(),
        data: "AAAA".to_owned(),
    };
    let sent = veil::outgoing(
        &v.kasten.veil(),
        &[Message::UserImages {
            text: "Look".to_owned(),
            images: vec![picture("duplicate-score-for-photos.md"), picture("cat.png")],
        }],
    );
    let Message::UserImages { text, images } = &sent[0] else {
        panic!("{sent:?}")
    };
    assert_eq!(images.len(), 1);
    assert!(text.contains(veil::NOT_SENT));
}

#[test]
fn a_stand_in_split_over_pieces_reaches_the_person_whole() {
    let v = with_words();
    hide(&v, CARD);
    let now = v.kasten.veil();
    let stand_in = stand_in(&v);
    // The word the core uses is the word this module looks for.
    assert!(stand_in.starts_with("[[hidden page "), "{stand_in}");
    let said = Mutex::new(String::new());
    let out = |piece: &str| said.lock().unwrap().push_str(piece);
    let shown = veil::Shown::new(&now, &out);
    for piece in format!("Ah, {stand_in} and the hid").chars() {
        shown.push(&piece.to_string());
    }
    shown.flush();
    assert_eq!(
        *said.lock().unwrap(),
        format!("Ah, [[{TITLE}]] and the hid")
    );
}
