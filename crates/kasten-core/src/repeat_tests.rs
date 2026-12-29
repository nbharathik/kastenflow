use serde_json::Value;

use super::*;

fn cases() -> Value {
    serde_json::from_str(include_str!("../../../fixtures/days/repeat.json")).unwrap()
}

#[test]
fn the_next_day_follows_the_words_and_nothing_is_guessed() {
    for case in cases()["next"].as_array().unwrap() {
        let text = case["text"].as_str().unwrap();
        let today = Day::parse(case["today"].as_str().unwrap()).unwrap();
        let due = due_date(text).and_then(|day| Day::parse(&day));
        let found = repeat_of(text).map(|rule| rule.next(due, today).to_string());
        assert_eq!(found.as_deref(), case["next"].as_str(), "{text:?}");
    }
}

#[test]
fn a_day_is_set_where_it_stands() {
    for case in cases()["day"].as_array().unwrap() {
        let found = with_day(
            case["text"].as_str().unwrap(),
            case["day"].as_str().unwrap(),
        );
        assert_eq!(found.as_deref(), case["out"].as_str(), "{case}");
    }
}

#[test]
fn a_day_is_taken_away_with_its_time() {
    for case in cases()["undated"].as_array().unwrap() {
        let found = without_day(case["text"].as_str().unwrap());
        assert_eq!(found, case["out"].as_str().unwrap(), "{case}");
    }
}

#[test]
fn a_day_is_taken_out_with_its_time() {
    for (text, out) in [
        ("Call Ana @2026-12-25 14:00 #work", "Call Ana #work"),
        ("Call Ana [[2026-12-25|friday]] 9:05", "Call Ana"),
        ("Call 📅 2026-12-25 14:00", "Call 14:00"),
        ("@2026-12-25 call Ana", "call Ana"),
        ("Call Ana @2026-02-30", "Call Ana @2026-02-30"),
    ] {
        assert_eq!(without_day(text), out);
    }
}

#[test]
fn ticking_writes_the_next_one_and_unticking_takes_it_back() {
    for case in cases()["tick"].as_array().unwrap() {
        let found = tick(
            case["body"].as_str().unwrap(),
            case["line"].as_u64().unwrap() as usize,
            case["done"].as_bool().unwrap(),
            case["today"].as_str().unwrap(),
        );
        let name = &case["name"];
        assert_eq!(
            found.as_ref().map(|t| t.body.as_str()),
            case["out"].as_str(),
            "{name}"
        );
        let next = found.and_then(|t| t.next).map(|n| u64::from(n.line));
        assert_eq!(next, case["next"].as_u64(), "{name}");
    }
}

#[test]
fn ticking_and_unticking_gives_back_every_byte() {
    for case in cases()["tick"].as_array().unwrap() {
        if !case["done"].as_bool().unwrap() || case["out"].is_null() {
            continue;
        }
        let (body, today) = (
            case["body"].as_str().unwrap(),
            case["today"].as_str().unwrap(),
        );
        let line = case["line"].as_u64().unwrap() as usize;
        let ticked = tick(body, line, true, today).unwrap();
        let back = tick(&ticked.body, line, false, today).unwrap();
        assert_eq!(back.body, body, "{}", case["name"]);
        assert_eq!(back.taken_back, ticked.next.is_some(), "{}", case["name"]);
    }
}

#[test]
fn a_to_do_ticked_again_and_again_keeps_its_own_day() {
    for case in cases()["chain"].as_array().unwrap() {
        let mut body = format!("- [ ] {}\n", case["text"].as_str().unwrap());
        for line in 0..case["times"].as_u64().unwrap() as usize {
            let due = extract(&body).tasks[line].due.clone().unwrap();
            let ticked = tick(&body, line, true, &due).unwrap();
            let back = tick(&ticked.body, line, false, &due).unwrap();
            assert_eq!(back.body, body);
            body = ticked.body;
        }
        assert_eq!(body, case["out"].as_str().unwrap());
    }
}
