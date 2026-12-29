//! The citations in a page's words. A page writes `[@key, p. 4]` where it cites a work; on a slide the work belongs in
//! the slide's citation at its foot, which writes who and when, is numbered and is counted in the list of references.
//! So the brackets are taken out of the words a page put on a slide, and their keys are handed over.

use serde_json::Value;

use super::inline::with_places;
use crate::model::Element;

/// What stands between a citation and what is written beside it, such as a link back to the source.
const BETWEEN: [char; 3] = ['·', '•', '|'];

/// The key an `@` begins at the start of `text`: letters, digits and `_`, with other marks only inside it.
fn key_at(text: &[char]) -> Option<String> {
    let word = |c: char| c.is_alphanumeric() || c == '_';
    let inner = |c: char| ":.#$%&-+?<>~/".contains(c);
    if !text.first().is_some_and(|&c| word(c)) {
        return None;
    }
    let mut end = 1;
    while end < text.len()
        && (word(text[end])
            || (inner(text[end]) && text.get(end + 1).is_some_and(|&next| word(next))))
    {
        end += 1;
    }
    Some(text[..end].iter().collect())
}

/// The keys of what stands between two brackets: a work for each part between `;`, each with its key after an `@`.
fn keys_of(inside: &[char]) -> Option<Vec<String>> {
    inside
        .split(|&c| c == ';')
        .map(|part| {
            let at = part.iter().position(|&c| c == '@')?;
            let before = part[..at].strip_suffix(&['-']).unwrap_or(&part[..at]);
            if before.last().is_some_and(|c| !c.is_whitespace()) {
                return None;
            }
            key_at(&part[at + 1..])
        })
        .collect()
}

/// The first citation from `from`: where it begins and ends, and its keys. What is `fixed`, such as code, is no citation.
fn next_group(c: &[char], fixed: &[bool], from: usize) -> Option<(usize, usize, Vec<String>)> {
    let mut i = from;
    while i < c.len() {
        if c[i] == '[' && !fixed[i] {
            let close = c[i + 1..].iter().position(|&x| x == ']' || x == '[');
            if let Some(end) = close.map(|n| i + 1 + n)
                && c[end] == ']'
                && !fixed[i..=end].contains(&true)
                && c.get(end + 1) != Some(&'(')
                && let Some(keys) = keys_of(&c[i + 1..end])
            {
                return Some((i, end + 1, keys));
            }
        }
        i += 1;
    }
    None
}

/// Which characters of `c` stay once the citations are out, and the keys in their order.
fn cut(c: &[char], fixed: &[bool], keys: &mut Vec<String>) -> Vec<bool> {
    let mut stays = vec![true; c.len()];
    let mut from = 0;
    while let Some((start, end, found)) = next_group(c, fixed, from) {
        keys.extend(found);
        stays[start..end].fill(false);
        // One space goes with it, so that no two stand together and none is left before a full stop.
        let after = c.get(end).copied();
        if start > 0
            && c[start - 1].is_whitespace()
            && after.is_none_or(|x| x.is_whitespace() || ".,;:!?)".contains(x))
        {
            stays[start - 1] = false;
        }
        from = end;
    }
    if from == 0 {
        return stays;
    }
    // What parted it from its neighbour has nothing to part at the edge of a line.
    let edge = |i: usize| BETWEEN.contains(&c[i]) || c[i].is_whitespace();
    let words = |i: &usize| stays[*i] && !edge(*i);
    let first = (0..c.len()).find(words).unwrap_or(c.len());
    let last = (0..c.len()).rfind(words).map_or(first, |i| i + 1);
    stays[..first].fill(false);
    stays[last..].fill(false);
    stays
}

/// Which characters of a line of Markdown are code.
fn code_in(c: &[char]) -> Vec<bool> {
    let mut code = vec![false; c.len()];
    let bar = |i: usize| c[i..].iter().take_while(|&&x| x == '`').count();
    let mut i = 0;
    while i < c.len() {
        let n = bar(i);
        if n == 0 {
            i += 1;
            continue;
        }
        let mut j = i + n;
        while j < c.len() && bar(j) != n {
            j += bar(j).max(1);
        }
        let end = if j < c.len() { j + n } else { i + n };
        code[i..end].fill(true);
        i = end;
    }
    code
}

/// The citations written in a line of Markdown, as they are written.
pub(super) fn groups_in(line: &str) -> Vec<String> {
    let c: Vec<char> = line.chars().collect();
    let code = code_in(&c);
    let mut found = Vec::new();
    let mut from = 0;
    while let Some((start, end, _)) = next_group(&c, &code, from) {
        found.push(c[start..end].iter().collect());
        from = end;
    }
    found
}

/// How many bytes of `text` are the citations it begins with, the space before each counted.
pub(super) fn cites_next(text: &str) -> usize {
    let c: Vec<char> = text.chars().collect();
    let code = vec![false; c.len()];
    let mut from = 0;
    while let Some((start, end, _)) = next_group(&c, &code, from) {
        if c[from..start]
            .iter()
            .any(|&x| !x.is_whitespace() && x != '\\')
        {
            break;
        }
        from = end;
    }
    c[..from].iter().map(|x| x.len_utf8()).sum()
}

/// What a page says, for the speaker to read: its citations stand at the foot of the slide, so their brackets and keys go,
/// and a link to a place of the host leads there. Code stays as it is.
pub(crate) fn spoken(markdown: &str) -> String {
    if !markdown.contains('@') && !markdown.contains("](") {
        return markdown.to_owned();
    }
    let mut fence: Option<char> = None;
    let mut out: Vec<String> = Vec::new();
    for line in markdown.lines() {
        let bar = line
            .trim_start_matches(['>', ' '])
            .chars()
            .next()
            .filter(|b| line.contains(&b.to_string().repeat(3)) && matches!(b, '`' | '~'));
        if bar.is_some() || fence.is_some() {
            fence = match (fence, bar) {
                (None, bar) => bar,
                (Some(open), Some(bar)) if open == bar => None,
                (open, _) => open,
            };
            out.push(line.to_owned());
            continue;
        }
        let words = line.trim_start_matches(['>', ' ', '\t']);
        let head = &line[..line.len() - words.len()];
        // Markdown written from words has a backslash before a bracket.
        let c: Vec<char> = words
            .replace("\\[@", "[@")
            .replace("\\[-@", "[-@")
            .chars()
            .collect();
        let mut keys = Vec::new();
        let stays = cut(&c, &code_in(&c), &mut keys);
        if keys.is_empty() {
            out.push(with_places(line));
            continue;
        }
        let left: String = c
            .iter()
            .zip(&stays)
            .filter(|(_, s)| **s)
            .map(|(x, _)| x)
            .collect();
        if !left.is_empty() {
            out.push(format!("{head}{}", with_places(&left)));
        }
    }
    out.join("\n").trim().to_owned()
}

/// Takes the citations out of a line's runs. True when nothing is left of a line that cited.
fn lift_line(runs: &mut Vec<Value>, keys: &mut Vec<String>) -> bool {
    let words = |run: &Value| run["t"].as_str().unwrap_or_default().to_owned();
    let mut c = Vec::new();
    let mut fixed = Vec::new();
    for run in runs.iter() {
        let own = run["code"] == Value::Bool(true) || run.get("link").is_some_and(|l| !l.is_null());
        for x in words(run).chars() {
            c.push(x);
            fixed.push(own);
        }
    }
    let before = keys.len();
    let stays = cut(&c, &fixed, keys);
    if keys.len() == before {
        return false;
    }
    let mut at = 0;
    for run in runs.iter_mut() {
        let own: Vec<char> = words(run).chars().collect();
        let left: String = own
            .iter()
            .enumerate()
            .filter(|(i, _)| stays[at + i])
            .map(|(_, x)| *x)
            .collect();
        at += own.len();
        run["t"] = Value::String(left);
    }
    runs.retain(|run| !words(run).is_empty());
    runs.is_empty()
}

fn lift_in(value: &mut Value, keys: &mut Vec<String>) {
    match value {
        Value::Object(map) => {
            if let Some(Value::Array(lines)) = map.get_mut("paragraphs") {
                let mut left = Vec::with_capacity(lines.len());
                for mut line in std::mem::take(lines) {
                    let emptied = line
                        .get_mut("runs")
                        .and_then(Value::as_array_mut)
                        .is_some_and(|runs| lift_line(runs, keys));
                    if !emptied {
                        left.push(line);
                    }
                }
                if left.is_empty() {
                    left.push(serde_json::json!({ "runs": [] }));
                }
                *lines = left;
            }
            for (_, child) in map.iter_mut().filter(|(name, _)| *name != "paragraphs") {
                lift_in(child, keys);
            }
        }
        Value::Array(list) => list.iter_mut().for_each(|child| lift_in(child, keys)),
        _ => {}
    }
}

/// Takes the citations out of the words of an element a page made, and answers the keys they name, each once.
pub fn lift_citations(element: &mut Element) -> Vec<String> {
    let mut keys = Vec::new();
    let Ok(mut value) = serde_json::to_value(&*element) else {
        return keys;
    };
    if !value.to_string().contains('@') {
        return keys;
    }
    lift_in(&mut value, &mut keys);
    if keys.is_empty() {
        return keys;
    }
    match serde_json::from_value(value) {
        Ok(lifted) => *element = lifted,
        Err(_) => return Vec::new(),
    }
    let mut seen = std::collections::HashSet::new();
    keys.retain(|key| seen.insert(key.clone()));
    keys
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::page::{blocks, contents};
    use crate::resolve::Rect;

    fn lifted(markdown: &str) -> (String, Vec<String>) {
        let area = Rect {
            x: 0.0,
            y: 0.0,
            w: 600.0,
            h: 400.0,
        };
        let mut element = contents(&blocks(markdown), area, &Default::default()).remove(0);
        let keys = lift_citations(&mut element);
        let Element::Text(text) = element else {
            panic!("words are one text box");
        };
        let lines: Vec<String> = text.text.paragraphs.iter().map(|p| p.text()).collect();
        (lines.join("\n"), keys)
    }

    #[test]
    fn citations_leave_the_words_and_give_their_keys() {
        assert_eq!(
            lifted("Links beat folders [@ahrens2017, p. 4]. So say others [see @a; -@b.c] too."),
            (
                "Links beat folders. So say others too.".to_owned(),
                vec!["ahrens2017".into(), "a".into(), "b.c".into()]
            )
        );
    }

    #[test]
    fn a_quotation_keeps_its_way_back_to_the_source() {
        let page = "> Notes can meet.\n>\n> [@ahrens2017, p. 1] · [A primer, p. 1](kasten:pdf/a.pdf?page=1)";
        assert_eq!(
            lifted(page),
            (
                "Notes can meet.\nA primer, p. 1".to_owned(),
                vec!["ahrens2017".into()]
            )
        );
        assert_eq!(lifted("> Notes can meet.\n>\n> [@a]").0, "Notes can meet.");
    }

    #[test]
    fn the_notes_are_words_to_say() {
        let page = "Notes meet [@a, p. 1].\n\n> \\[@a, p. 1] · [A primer, p. 1](kasten:pdf/a%20b.pdf?page=1)\n\n```\n[@a]\n```\n\nUse `[@a]`.";
        assert_eq!(
            spoken(page),
            "Notes meet.\n\n> [A primer, p. 1](page:kasten:pdf/a%2520b.pdf?page=1)\n\n```\n[@a]\n```\n\nUse `[@a]`."
        );
        assert_eq!(
            spoken("No [link](https://a.b) goes"),
            "No [link](https://a.b) goes"
        );
    }

    #[test]
    fn what_only_looks_like_a_citation_stays() {
        for words in [
            "Write to [ann@example.org] now",
            "Use `[@key]` for it",
            "An [aside] and @ann",
        ] {
            let (left, keys) = lifted(words);
            assert_eq!(left, words.replace('`', ""));
            assert!(keys.is_empty());
        }
    }
}
