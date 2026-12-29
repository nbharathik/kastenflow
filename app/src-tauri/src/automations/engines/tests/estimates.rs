//! What the editor is told a run takes.

use kasten_core::automation::{Draft, Engine, Every, Limits, Step, Weekday, When};

use super::super::estimate;

fn draft(engine: Option<Engine>, days: Vec<Weekday>) -> Draft {
    let steps = match engine {
        Some(engine) => vec![Step::Ask {
            engine,
            provider: None,
            model: None,
        }],
        None => vec![Step::Journal {
            text: "Hello".to_owned(),
        }],
    };
    Draft {
        title: "Review".to_owned(),
        when: When::Time {
            every: Every::Week,
            at: "16:00".to_owned(),
            days,
            day: None,
        },
        steps,
        prompt: "Look back at the week".to_owned(),
        limits: Limits::default(),
        without_review: false,
    }
}

#[test]
fn an_estimate_is_rough_within_the_cap_and_nothing_without_an_agent() {
    let claude = estimate(&draft(Some(Engine::ClaudeCode), vec![Weekday::Friday]));
    assert!(claude.tokens >= 10_000 && claude.tokens < claude.most);
    assert_eq!((claude.most, claude.dollars), (200_000, Some(0.5)));
    assert_eq!(claude.runs, Some(5));
    let chat = estimate(&draft(Some(Engine::Chat), vec![Weekday::Friday]));
    assert!(chat.tokens > claude.tokens && chat.dollars.is_none());
    let mut small = draft(Some(Engine::Chat), vec![]);
    small.limits.tokens = 5_000;
    small.when = When::Button;
    let small = estimate(&small);
    assert_eq!((small.tokens, small.most, small.runs), (5_000, 5_000, None));
    let plain = estimate(&draft(None, vec![Weekday::Friday]));
    assert_eq!((plain.tokens, plain.most, plain.dollars), (0, 0, None));
}
