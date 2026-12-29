//! Widgets (docs/widgets.md): the examples both languages share, what may be
//! written by an agent, and the step that changes one inside a page.

use std::path::PathBuf;

use kasten_core::history::Actor;
use kasten_core::pages::{BlockRef, PageStep, edit_body};
use kasten_core::tags::formula::Day;
use kasten_core::widget::sums::{self, Env, Value as Sum};
use kasten_core::widget::{
    HELP, Level, Part, Widget, change, check, fence, is_widget, table, widgets_of,
};
use serde_json::{Map, Value, json};

use crate::common::NOW;
use crate::edit_page::{PAGE, done, edit, file, open_with, refused, text};

fn fixture(name: &str) -> Vec<Value> {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../../fixtures/widgets")
        .join(name);
    serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap()
}

fn str_of<'a>(value: &'a Value, key: &str) -> &'a str {
    value[key].as_str().unwrap()
}

fn as_json(part: &Part) -> Value {
    let settings: Vec<Value> = part
        .settings
        .iter()
        .map(|s| json!([s.key, s.value]))
        .collect();
    let parts: Vec<Value> = part.parts.iter().map(as_json).collect();
    json!({"kind": part.kind, "title": part.title, "settings": settings, "parts": parts})
}

#[test]
fn the_shared_examples_read_as_they_say_and_keep_every_byte() {
    let mut seen = Vec::new();
    for case in fixture("read.json") {
        let name = str_of(&case, "name");
        let source = str_of(&case, "source");
        let widget = Widget::parse(source);
        assert_eq!(widget.text(), source, "{name}");
        assert_eq!(
            widget.part.as_ref().map_or(Value::Null, as_json),
            case["part"],
            "{name}"
        );
        let levels: Vec<Value> = widget
            .problems
            .iter()
            .map(|p| serde_json::to_value(p.level).unwrap())
            .collect();
        assert_eq!(
            json!(levels),
            case["problems"],
            "{name}: {:?}",
            widget.problems
        );
        if let Some(part) = &widget.part {
            seen.extend(part.every().iter().map(|p| p.kind.clone()));
        }
    }
    for kind in table().parts.keys() {
        assert!(seen.contains(kind), "no example of {kind}");
    }
}

fn changes_of(value: &Value) -> Vec<(String, Option<Vec<String>>)> {
    let one = |v: &Value| v.as_str().unwrap().to_owned();
    let lines = |v: &Value| match v {
        Value::Null => None,
        Value::Array(all) => Some(all.iter().map(one).collect()),
        v => Some(vec![one(v)]),
    };
    let set = value.as_object().unwrap();
    set.iter().map(|(k, v)| (k.clone(), lines(v))).collect()
}

fn path_of(value: &Value) -> Vec<usize> {
    serde_json::from_value(value.clone()).unwrap()
}

#[test]
fn the_shared_changes_write_what_they_say() {
    for case in fixture("change.json") {
        let source = str_of(&case, "source");
        let made = change(
            source,
            &path_of(&case["path"]),
            &changes_of(&case["changes"]),
        );
        // A part that is not there is an error here, and changes nothing.
        let after = made.unwrap_or_else(|_| source.to_owned());
        assert_eq!(after, str_of(&case, "after"), "{}", case["name"]);
    }
}

fn sum_value(value: &Value) -> Sum {
    match value {
        Value::Number(n) => Sum::Number(n.as_f64().unwrap()),
        Value::String(text) => Sum::Text(text.clone()),
        Value::Bool(yes) => Sum::Yes(*yes),
        _ => Sum::Empty,
    }
}

fn worked(case: &Value) -> Result<Sum, String> {
    let env = Env {
        get: &|name| case["values"].get(name).map(sum_value),
        column: &|table, column| {
            let cells = case["columns"].get(format!("{table}.{column}"))?;
            Some(cells.as_array()?.iter().map(sum_value).collect())
        },
        today: Day::parse(str_of(case, "today")).unwrap(),
    };
    sums::evaluate(str_of(case, "formula"), &env)
}

#[test]
fn the_shared_sums_come_out_as_they_say() {
    for case in fixture("sums.json") {
        let made = worked(&case);
        if case["problem"] == true {
            let why = made.expect_err(&case.to_string());
            assert!(!why.is_empty(), "{case}");
            continue;
        }
        match (made, sum_value(&case["value"])) {
            (Ok(Sum::Number(a)), Sum::Number(b)) => {
                assert!((a - b).abs() <= 1e-9 * b.abs().max(1.0), "{a}: {case}");
                assert!(a != 0.0 || a.is_sign_positive(), "minus nothing: {case}");
            }
            (made, value) => assert_eq!(made, Ok(value), "{case}"),
        }
    }
    for case in fixture("names.json") {
        assert_eq!(sums::slug(str_of(&case, "title")), str_of(&case, "name"));
    }
}

/// A row of numbers that is the same on every run.
struct Dice(u64);

impl Dice {
    fn below(&mut self, n: usize) -> usize {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        (self.0 % n as u64) as usize
    }
}

const ODD: [&str; 26] = [
    "counter: Water",
    "box",
    "- counter: A",
    "  value: 3",
    "- box: B",
    "  - field: Ü",
    "\t- sum",
    "\t\tformula: a + 1",
    "    value:",
    "value : 4  ",
    "# words",
    "",
    "   ",
    "-",
    "- ",
    ": x",
    "words",
    "colour: blue",
    "row: a | b\\|c",
    "row: d",
    "VERSION: 1",
    "\u{a0}goal: 1",
    "- 💧: x",
    "a\rb: c",
    "-: -",
    "\u{feff}step: 1",
];

#[test]
fn any_mix_of_lines_is_read_whole_and_changed_only_where_asked() {
    let mut dice = Dice(0x9e37_79b9_7f4a_7c15);
    for _ in 0..4000 {
        let mut source = String::new();
        let count = dice.below(9);
        for n in 0..count {
            source.push_str(ODD[dice.below(ODD.len())]);
            if n + 1 < count || dice.below(2) == 0 {
                source.push_str(["\n", "\n", "\r\n"][dice.below(3)]);
            }
        }
        let widget = Widget::parse(&source);
        assert_eq!(widget.text(), source);
        check(&source);
        let Some(root) = &widget.part else { continue };
        // The way to some part, and the part there.
        let (mut path, mut part) = (Vec::new(), root);
        while !part.parts.is_empty() && dice.below(3) > 0 {
            path.push(dice.below(part.parts.len()));
            part = &part.parts[path[path.len() - 1]];
        }
        let set = |key: &str, value: &str| [(key.to_owned(), Some(vec![value.to_owned()]))];
        for key in ["value", "goal", "row"] {
            let after = change(&source, &path, &set(key, "77")).unwrap();
            let read = Widget::parse(&after);
            let there = read.part.as_ref().unwrap().at(&path).unwrap();
            assert_eq!(there.one(key), Some("77"), "{source:?} became {after:?}");
            assert_eq!(there.all(key).count(), 1);
            // Every other line is there still, in its order. (An empty one
            // that is now last, without a line end, is not seen by `lines`.)
            let own: Vec<usize> = part.all(key).map(|s| s.line).collect();
            let kept = source
                .lines()
                .enumerate()
                .filter(|(n, line)| !own.contains(n) && !line.is_empty());
            let mut left = after.lines();
            for (_, line) in kept {
                assert!(
                    left.any(|l| l == line),
                    "{line:?} of {source:?} in {after:?}"
                );
            }
            // The same again changes nothing.
            assert_eq!(change(&after, &path, &set(key, "77")).unwrap(), after);
        }
    }
}

#[test]
fn any_mix_of_signs_is_a_value_or_a_problem() {
    const BITS: [&str; 24] = [
        "1",
        "0",
        "2.5",
        "a",
        "none",
        "t.c",
        "t.d",
        "+",
        "-",
        "*",
        "/",
        "%",
        "^",
        "(",
        ")",
        ",",
        "=",
        "<",
        "if(",
        "sum(",
        "round(",
        "if_empty(",
        "\"x\"",
        "9999999999999999999",
    ];
    let mut dice = Dice(42);
    for _ in 0..20_000 {
        let formula: Vec<&str> = (0..dice.below(12)).map(|_| BITS[dice.below(24)]).collect();
        let case = json!({
            "formula": formula.join(" "), "today": "2026-12-20",
            "values": {"a": 1e300, "none": null}, "columns": {"t.c": [1, null, 1e300]},
        });
        if let Ok(value) = worked(&case) {
            assert_ne!(value, Sum::Empty, "{case}");
            assert!(!matches!(value, Sum::Number(n) if !n.is_finite()), "{case}");
        }
    }
}

fn wrongs(source: &str) -> Vec<String> {
    let all = check(source);
    assert!(all.iter().all(|p| p.level == Level::Refuse));
    all.into_iter().map(|p| p.text).collect()
}

#[test]
fn every_example_of_the_table_and_of_the_help_may_be_written() {
    for (kind, part) in &table().parts {
        assert!(
            HELP.contains(kind.as_str()),
            "the help does not name {kind}"
        );
        for key in part.settings.keys().filter(|k| *k != "name") {
            assert!(
                HELP.contains(key.as_str()),
                "the help leaves out {key} of {kind}"
            );
        }
        if let Some(example) = &part.example {
            assert_eq!(wrongs(example), [""; 0], "{example}");
        }
    }
    assert!(HELP.chars().count() <= 3500);
    let shown = widgets_of(HELP);
    assert_eq!(shown.len(), 3);
    for widget in shown {
        assert_eq!(wrongs(&widget.source), [""; 0], "{}", widget.source);
    }
    // Every widget shown in the guide to the format, but for its fences.
    let loan = fixture("read.json");
    let loan = loan
        .iter()
        .find(|c| str_of(c, "name").contains("loan"))
        .unwrap();
    assert_eq!(wrongs(str_of(loan, "source")), [""; 0]);
}

#[test]
fn what_an_agent_may_not_write_is_refused_with_the_way_out() {
    for (source, words) in [
        ("couter: Water", "Did you mean “counter”?"),
        ("counter: Water\nvalu: 3", "Did you mean “value”?"),
        ("counter: Water\nvalue: three", "value is a number"),
        ("counter: Water\nvalue: 1,250", "value is a number"),
        ("counter: Water\nmin: 9\nmax: 3", "min (9) must be less"),
        ("clock\nface: round", "figures, dial"),
        ("clock\nzone: Berlin", "time zone"),
        ("clock\nseconds: maybe", "yes or no"),
        ("countdown: Trip", "needs to"),
        ("countdown: Trip\nto: 2026-02-30", "is a day such as"),
        ("countdown: Trip\ntimer: soon", "25m"),
        ("habit: Read\nweeks: 90", "goes from 1 to 53"),
        ("habit: Read\ndone: 2026-12-04..2026-12-01", "list of days"),
        ("button: Go", "needs text"),
        ("button: Go\ndo: launch\ntext: x", "is one of"),
        ("box: Empty", "needs parts"),
        ("box\n- sum: X", "needs a formula"),
        ("box\n- sum: X\n  formula: 1 +", "stops where a value"),
        (
            "box\n- field: Price\n- sum: X\n  formula: prise * 2",
            "Did you mean “price”?",
        ),
        (
            "box\n- sum: A\n  formula: b\n- sum: B\n  formula: a",
            "from itself",
        ),
        ("table: T\ncolumns: A | B\nrow: 1 | 2 | 3", "3 cells for 2"),
        (
            "table: T\ncolumns: A\ncalc: B = c * 2",
            "“c”, which is not there",
        ),
        ("table: T", "needs rows"),
        ("chart: T\nshow: tasks", "needs by"),
        ("number: T\ntake: sum", "needs property"),
        ("choice: T\noption: A\nvalue: B", "none of the options"),
        ("steps: T\nstep: a\ndone: 2", "there are 1"),
        ("form: New book\nask: author", "needs tag"),
        ("form\ntag: book\nask: a\nask: A (required)", "twice"),
        ("counter: A\nvalue: 1\nvalue: 2", "stands twice"),
        ("counter: A\nsome words", "neither a setting"),
        ("counter: A\n```", "would end the widget"),
        ("counter: A\n# a\rb", "line break in its middle"),
        ("counter: A\nversion: 3", "newer version"),
        ("", "empty"),
    ] {
        let found = wrongs(source);
        assert!(
            found.iter().any(|w| w.contains(words)),
            "{source:?}: {found:?}"
        );
    }
    let rows = format!("table: T\ncolumns: A\n{}", "row: 1\n".repeat(501));
    assert!(wrongs(&rows)[0].contains("at most 500 lines"));
    let parts = format!("box\n{}", "- counter: A\n".repeat(200));
    assert!(wrongs(&parts)[0].contains("at most 200 parts"));
    let deep: String = (0..7)
        .map(|n| format!("{}- box: A\n", "  ".repeat(n)))
        .collect();
    assert!(wrongs(&deep)[0].contains("at most 6 deep") || wrongs(&deep).len() > 1);
    let long = format!("text: {}", "a".repeat(65536));
    assert!(wrongs(&long)[0].contains("over 64 kB"));
}

#[test]
fn a_fence_goes_round_a_widget_and_comes_off_again() {
    assert!(is_widget("widget") && is_widget(" widget x") && !is_widget("widgets"));
    for source in [
        "counter: A\nvalue: 1",
        "",
        "text: a\n````\nb",
        "counter: A\r\nvalue: 1",
    ] {
        let body = format!("Words\n\n{}\n\nMore\n", fence(source));
        let found = widgets_of(&body);
        assert_eq!(found.len(), 1, "{body}");
        assert_eq!(found[0].source, source);
    }
    let page = "~~~widget\ncounter: A\n~~~\n\n```js\ncounter: B\n```\n\n    ```widget\n\n   ```` widget\n   box: C\n   ````\n\n```widget\ncounter: D";
    let found = widgets_of(page);
    let titles: Vec<&str> = found.iter().map(|w| w.title.as_str()).collect();
    assert_eq!(titles, ["A", "C", "D"]);
    assert_eq!(found[0].kind, "counter");
}

const BODY: &str = "# Day\n\n```widget\ncounter: Water\n# mine\nvalue:  3 \ncolour: blue\n```\n\nWords.\n\n~~~widget\nbox: Trip\n- field: Price\n  value: 10\n- sum: Twice\n  formula: price * 2\n~~~\n";

fn widget_step(body: &str, n: usize, path: &[usize], set: Value) -> PageStep {
    let widget = widgets_of(body).remove(n);
    let set: Map<String, Value> = serde_json::from_value(set).unwrap();
    PageStep::Widget {
        block: BlockRef {
            block: widget.block,
            hash: widget.hash,
        },
        path: path.to_vec(),
        set,
    }
}

#[test]
fn the_step_writes_only_the_bytes_of_the_value() {
    let made = edit_body(
        BODY,
        &[
            widget_step(BODY, 0, &[], json!({"value": 4})),
            widget_step(BODY, 1, &[0], json!({"value": "12", "unit": "€"})),
        ],
    )
    .unwrap();
    let want = BODY
        .replace("value:  3 ", "value:  4 ")
        .replace("value: 10\n", "value: 12\n  unit: €\n");
    assert_eq!(made.body, want);
    assert!(made.removed < 0.03, "{}", made.removed);
    // The same value again is no change.
    let same = edit_body(BODY, &[widget_step(BODY, 0, &[], json!({"value": 3}))]).unwrap();
    assert!(!same.changed);
    let windows = BODY.replace('\n', "\r\n");
    let step = widget_step(&windows, 0, &[], json!({"goal": 8, "colour": null}));
    let made = edit_body(&windows, &[step]).unwrap();
    assert_eq!(made.body, windows.replace("colour: blue", "goal: 8"));
}

#[test]
fn the_step_refuses_what_would_not_stand() {
    let why = |path: &[usize], n, set| {
        edit_body(BODY, &[widget_step(BODY, n, path, set)])
            .unwrap_err()
            .to_string()
    };
    assert!(why(&[], 0, json!({"value": "many"})).contains("is a number"));
    assert!(why(&[], 0, json!({"valeu": 1})).contains("Did you mean “value”?"));
    assert!(why(&[], 0, json!({"value": {"a": 1}})).contains("takes words"));
    assert!(why(&[], 0, json!({"a: b\nc": "x"})).contains("name of a setting"));
    assert!(why(&[], 0, json!({})).contains("names no setting"));
    assert!(why(&[7], 1, json!({"value": 1})).contains("no part at the path"));
    // A new title takes the name from under a sum.
    assert!(why(&[0], 1, json!({"title": "Cost"})).contains("“price”"));
    let code = "```js\nvalue: 1\n```\n";
    let block = kasten_core::pages::blocks_of(code).remove(0);
    let step = PageStep::Widget {
        block: BlockRef {
            block: block.id,
            hash: block.hash,
        },
        path: vec![],
        set: Map::from_iter([("value".to_owned(), json!(2))]),
    };
    let not = edit_body(code, &[step]).unwrap_err().to_string();
    assert!(not.contains("is not a widget"), "{not}");
}

#[test]
fn an_agent_changes_a_counter_and_undo_gives_the_page_back() {
    let (t, k, s) = open_with("", BODY);
    let before = text(&t);
    let step = widget_step(BODY, 0, &[], json!({"value": 4}));
    done(k.agent_run(&s, &edit(vec![step.clone()]), NOW).unwrap());
    let now = text(&t);
    assert!(now.contains("value:  4 \ncolour: blue\n"), "{now}");
    assert!(now.ends_with(&BODY[BODY.find("Words.").unwrap()..]));
    // The step was made for the page as it was read.
    let late = refused(k.agent_run(&s, &edit(vec![step]), NOW));
    assert!(late.contains("changed since you read it"), "{late}");
    assert_eq!(text(&t), now);
    k.undo_session(&s.id, NOW).unwrap();
    assert_eq!(text(&t), before);
}

#[test]
fn a_page_changed_by_hand_in_between_refuses_the_step() {
    let (t, k, s) = open_with("", BODY);
    let step = widget_step(BODY, 0, &[], json!({"value": 4}));
    let other = file("", &BODY.replace("value:  3 ", "value: 9"));
    std::fs::write(t.vault.root().join(PAGE), &other).unwrap();
    let why = refused(k.agent_run(&s, &edit(vec![step]), NOW));
    assert!(why.contains("changed since you read it"), "{why}");
    assert_eq!(text(&t), other);
}

#[test]
fn a_page_with_widgets_saves_byte_for_byte() {
    let mut odd: String = fixture("read.json")
        .iter()
        .filter(|case| !str_of(case, "source").contains('\r'))
        .map(|case| fence(str_of(case, "source")) + "\n\n")
        .collect();
    odd.push_str("Last words.\n");
    let (t, k, _s) = open_with("", "Old\n");
    for body in [BODY.to_owned(), odd.clone(), odd.replace('\n', "\r\n")] {
        let base = k.read(PAGE).unwrap().hash;
        k.save_body(&Actor::Human, PAGE, &body, &base, NOW).unwrap();
        assert_eq!(
            text(&t)
                .split_once("---\n")
                .unwrap()
                .1
                .split_once("---\n")
                .unwrap()
                .1,
            body
        );
    }
}

#[test]
fn the_pages_with_a_form_are_found_by_how_a_form_begins() {
    let body = "Fill in my widget form.\n\n```widget\nform: New book\ntag: book\n```\n";
    let (_t, k, _) = open_with("", body);
    let hits = k.search("\"widget form\"", 60).unwrap();
    assert!(hits.iter().any(|h| h.path == PAGE), "{hits:?}");
}
