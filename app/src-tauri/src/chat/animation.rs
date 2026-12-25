//! Asking for an animation: how one is written, told to the model only with
//! a message that asks for one. Every other message, and the prompt a thread
//! starts with, stay as they are.

/// How a program is written, in a few words (packages/animation).
pub const HELP: &str = include_str!("../../../../packages/animation/short-help.md");

/// How the chat takes an animation: as a block of the answer, which the window runs.
const ANSWER: &str = "The user asks for an animation. Answer with a sentence at most and one fenced code block that begins with ```animation and holds the whole program. KastenFlow runs it, shows it in this chat, and has buttons that add it to a page or a slide, so do not put it in a page yourself. Only to change an animation that is in the vault already, use the `animation` tool if you have it.";

/// The ways to ask that do not name an animation.
const PHRASES: [&str; 4] = [
    "make this move",
    "make it move",
    "bring this to life",
    "bring it to life",
];

/// Whether the person's own words ask for an animation: a word that begins
/// with "animat" (`/animation` too), or one of the usual phrases. The name
/// of a file (`pendulum.animation.svg`) is not such a word.
pub fn asked(words: &str) -> bool {
    let words = words.to_lowercase();
    PHRASES.iter().any(|phrase| words.contains(phrase))
        || words.match_indices("animat").any(|(at, _)| {
            !words[..at]
                .chars()
                .next_back()
                .is_some_and(|before| before.is_alphanumeric() || before == '.')
        })
}

/// `message` as the model reads it, with the help when `words`, the part of
/// it the person wrote, ask for an animation.
pub fn with_help(message: String, words: &str) -> String {
    if !asked(words) {
        return message;
    }
    format!(
        "{message}\n\n<animation-help>\n{ANSWER}\n\n{}\n</animation-help>",
        HELP.trim()
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_words_that_ask_for_an_animation_bring_the_help() {
        for words in [
            "Make an animation of a pendulum",
            "Animate this",
            "/animation a queue",
            "please make this move",
        ] {
            assert!(asked(words), "{words}");
            let sent = with_help(words.to_owned(), words);
            assert!(sent.starts_with(words) && sent.contains("```animation"));
            assert!(sent.contains(HELP.trim()));
        }
        for words in [
            "Summarise this page",
            "Is a stone inanimate?",
            "What is in assets/pendulum.animation.svg?",
            "Move this card",
        ] {
            assert!(!asked(words), "{words}");
            assert_eq!(with_help(words.to_owned(), words), words);
        }
    }

    #[test]
    fn what_is_attached_does_not_ask() {
        let message = "<context>\nAn animation studio\n</context>\n\nSummarise this";
        assert_eq!(with_help(message.to_owned(), "Summarise this"), message);
    }

    #[test]
    fn the_prompt_of_a_thread_does_not_carry_the_help() {
        let v = crate::chat::tests::vault();
        let prompt = crate::chat::prompt::system(&v.kasten, "2026-10-22", Default::default());
        assert!(!prompt.contains(HELP.trim()) && !prompt.contains("```animation"));
    }
}
