//! The language of code that nobody named, from the words that begin its lines. It says nothing
//! when it cannot tell: plain code reads better than code in the wrong colours.

/// What only one of the languages writes, and which it is. A sign is looked for at the start of a
/// line, or anywhere in it when it begins with a space.
const SIGNS: &[(&str, &[&str])] = &[
    (
        "rust",
        &[
            "fn ",
            "pub fn ",
            "let mut ",
            "impl ",
            "use std::",
            "#[derive",
        ],
    ),
    ("go", &["package ", "func ", "fmt.", " := "]),
    (
        "cpp",
        &["#include ", "std::", "int main(", "template <", "template<"],
    ),
    (
        "java",
        &[
            "public class ",
            "public static ",
            "import java",
            "private final ",
        ],
    ),
    (
        "typescript",
        &["interface ", "export type ", "type ", "export interface "],
    ),
    (
        "javascript",
        &[
            "const ",
            "function ",
            "async function ",
            "export ",
            "console.",
            " => ",
        ],
    ),
    (
        "python",
        &[
            "def ",
            "elif ",
            "print(",
            "@dataclass",
            "async def ",
            "with open(",
            " in range(",
            "import ",
            "from ",
            "class ",
        ],
    ),
    (
        "sql",
        &[
            "select ",
            "insert into ",
            "create table ",
            "update ",
            "delete from ",
            "group by ",
        ],
    ),
    (
        "bash",
        &[
            "#!/bin/", "$ ", "sudo ", "git ", "npm ", "cargo ", "pip ", "cd ", "echo ", "curl ",
        ],
    ),
    ("html", &["<!doctype", "<html", "<div", "<p>", "<ul", "</"]),
];

/// The language `code` looks to be written in, or `text` when nothing in it tells.
pub fn guess_language(code: &str) -> &'static str {
    let trimmed = code.trim();
    if matches!(trimmed.as_bytes().first(), Some(b'{' | b'['))
        && serde_json::from_str::<serde_json::Value>(trimmed).is_ok()
    {
        return "json";
    }
    let lines: Vec<String> = code
        .lines()
        .map(|line| line.trim().to_ascii_lowercase())
        .collect();
    let count = |signs: &[&str]| {
        lines
            .iter()
            .filter(|line| {
                signs.iter().any(|sign| match sign.strip_prefix(' ') {
                    Some(_) => line.contains(sign),
                    None => line.starts_with(sign),
                })
            })
            .count()
    };
    let mut best = ("text", 0);
    for (language, signs) in SIGNS {
        let found = count(signs);
        // The first of two that are as likely: the list goes from the telling signs to the common ones.
        if found > best.1 {
            best = (language, found);
        }
    }
    best.0
}

#[cfg(test)]
mod tests {
    use super::guess_language;

    #[test]
    fn code_is_told_by_the_words_its_lines_begin_with() {
        for (code, language) in [
            ("def fib(n):\n    return n\n\nprint(fib(3))", "python"),
            ("pub fn main() {\n    let mut x = 1;\n}", "rust"),
            ("const a = 1;\nfunction b() {}", "javascript"),
            ("SELECT name\nFROM people\nGROUP BY name", "sql"),
            ("{\"a\": [1, 2]}", "json"),
            ("$ npm install\n$ npm test", "bash"),
            ("#include <stdio.h>\nint main() {}", "cpp"),
        ] {
            assert_eq!(guess_language(code), language, "{code}");
        }
    }

    #[test]
    fn words_that_are_no_code_stay_plain() {
        assert_eq!(guess_language("One line\nand another"), "text");
        assert_eq!(guess_language(""), "text");
    }
}
