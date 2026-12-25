//! The words of a search as SQLite reads them, and where they stand in a
//! text. SQLite itself says where, so what is lit is what was found, accents
//! and all.

use rusqlite::Connection;

use super::store::spaced;
use crate::error::Result;
use crate::index::scripts::tokenizer;
use crate::search::Span;

/// All words, each also as the beginning of a longer one; None without any.
pub(crate) fn expression(words: &[String]) -> Option<String> {
    joined(words, " AND ")
}

/// Any of the words, for a text that need not hold them all.
pub(crate) fn any_of(words: &[String]) -> Option<String> {
    joined(words, " OR ")
}

fn joined(words: &[String], between: &str) -> Option<String> {
    let parts: Vec<String> = words
        .iter()
        .filter(|w| w.chars().any(char::is_alphanumeric))
        .map(|w| format!("\"{}\"*", spaced(w).replace(['"', '\0'], " ")))
        .collect();
    (!parts.is_empty()).then(|| parts.join(between))
}

/// Where the words of `expression` stand in each of `texts`.
pub(crate) fn marks<'a>(
    texts: impl Iterator<Item = &'a str>,
    expression: &str,
) -> Result<Vec<Vec<Span>>> {
    let conn = Connection::open_in_memory()?;
    conn.execute_batch(&format!(
        "CREATE VIRTUAL TABLE t USING fts5(text, tokenize = \"{}\")",
        tokenizer()
    ))?;
    let mut out = Vec::new();
    for text in texts {
        // A sign that stands for a mark below is no part of any word.
        let plain = text.replace(['\u{1}', '\u{2}'], " ");
        conn.execute(
            "INSERT INTO t (rowid, text) VALUES (?1, ?2)",
            (out.len() as i64, spaced(&plain)),
        )?;
        out.push(plain);
    }
    let mut lit: Vec<Vec<Span>> = vec![Vec::new(); out.len()];
    let mut found =
        conn.prepare("SELECT rowid, highlight(t, 0, char(1), char(2)) FROM t WHERE t MATCH ?1")?;
    let mut rows = found.query([expression])?;
    while let Some(row) = rows.next()? {
        let at = row.get::<_, i64>(0)? as usize;
        lit[at] = spans(&out[at], &row.get::<_, String>(1)?);
    }
    Ok(lit)
}

/// The spans of `text` that `lit`, the same text spaced and with its marks
/// in it, shows, in UTF-16 units.
fn spans(text: &str, lit: &str) -> Vec<Span> {
    let mut out: Vec<Span> = Vec::new();
    let mut rest = text.chars().peekable();
    // Where the text is, where a mark began, and where its last sign ended.
    let (mut at, mut from, mut to) = (0u32, None, 0u32);
    for c in lit.chars() {
        match c {
            '\u{1}' => from = Some(None),
            '\u{2}' => {
                if let Some(Some(start)) = from.take() {
                    out.push([start, to]);
                }
            }
            // One that `spaced` put in stands where the text has none.
            _ if rest.peek() == Some(&c) => {
                rest.next();
                if let Some(start @ None) = &mut from {
                    *start = Some(at);
                }
                at += c.len_utf16() as u32;
                if from.is_some() && c != ' ' {
                    to = at;
                }
            }
            _ => {}
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn lit(text: &str, words: &[&str]) -> Vec<String> {
        let words: Vec<String> = words.iter().map(|w| (*w).to_owned()).collect();
        let marks = marks([text].into_iter(), &expression(&words).unwrap()).unwrap();
        let units: Vec<u16> = text.encode_utf16().collect();
        marks[0]
            .iter()
            .map(|[a, b]| String::from_utf16(&units[*a as usize..*b as usize]).unwrap())
            .collect()
    }

    #[test]
    fn lights_words_by_their_beginning_whatever_stands_before_them() {
        assert_eq!(
            lit("🛥️ Two Cafés by the sea", &["cafe", "se"]),
            ["Cafés", "sea"]
        );
        assert_eq!(lit("a — b, the ferry-boat", &["ferry-b"]), ["ferry-boat"]);
        assert_eq!(lit("明日は 図書館に行く。", &["図書館"]), ["図書館"]);
    }

    #[test]
    fn no_search_can_break_the_expression() {
        assert_eq!(expression(&["\"".into(), "—".into()]), None);
        assert_eq!(
            lit(
                "a word NOT here",
                &["NOT", "wo\"rd".replace('"', "").as_str()]
            ),
            ["word", "NOT"]
        );
    }
}
