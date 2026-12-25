//! A web page's bytes as text. Pages say which character set they are in, in
//! the answer's header or in a `<meta>` tag, and older ones are often not in
//! UTF-8: read as if they were, their letters would be lost for good.

use encoding_rs::{Encoding, UTF_8, WINDOWS_1252};

/// How far into a page its `<meta>` tag is looked for. The standard says 1024
/// bytes; pages with long comments in front go a little over.
const META_READ: usize = 4096;

/// The page's text. `kind` is the answer's `Content-Type`. The bytes may end in
/// the middle of a character (a page read for its title alone): that piece is
/// left out.
pub(crate) fn decode(bytes: &[u8], kind: Option<&str>) -> String {
    if let Some((set, mark)) = Encoding::for_bom(bytes) {
        return read(set, &bytes[mark..]);
    }
    let said = [
        kind.and_then(charset_in).and_then(named),
        meta_charset(&bytes[..bytes.len().min(META_READ)]),
    ];
    // A piece of a character at the end is a cut in UTF-8 only when the text
    // before it holds whole ones: alone, it is a letter of another set.
    let utf8 = std::str::from_utf8(bytes).map_or_else(
        |e| e.error_len().is_none() && !bytes[..e.valid_up_to()].is_ascii(),
        |_| true,
    );
    let plain = bytes.is_ascii();
    for set in said.into_iter().flatten() {
        // Every byte is a letter in a set of single bytes, so such a set is
        // never seen to be wrong. Text that reads as UTF-8 is UTF-8: a server's
        // default is sent with pages it knows nothing of.
        if utf8 && !plain && set.is_single_byte() {
            break;
        }
        let text = read(set, bytes);
        if !garbled(&text) {
            return text;
        }
    }
    if utf8 {
        return read(UTF_8, bytes);
    }
    let first = said.into_iter().flatten().next();
    read(first.unwrap_or(WINDOWS_1252), bytes)
}

/// `bytes` in `set`, without a character that is cut off at the end.
fn read(set: &'static Encoding, bytes: &[u8]) -> String {
    let mut decoder = set.new_decoder_without_bom_handling();
    let mut text = String::new();
    // Room for every byte becoming a mark for a character that cannot be read.
    text.reserve(
        decoder
            .max_utf8_buffer_length(bytes.len())
            .unwrap_or(bytes.len()),
    );
    let _ = decoder.decode_to_string(bytes, &mut text, false);
    text
}

/// Whether the text is not what the page meant: many of its letters beyond
/// ASCII could not be read. A bad byte or two in a page is the page's own.
fn garbled(text: &str) -> bool {
    let (mut letters, mut lost) = (0usize, 0usize);
    for c in text.chars().filter(|c| !c.is_ascii()) {
        letters += 1;
        lost += usize::from(c == char::REPLACEMENT_CHARACTER);
    }
    lost * 10 > letters
}

fn named(label: &str) -> Option<&'static Encoding> {
    Encoding::for_label(label.as_bytes())
}

/// The label after `charset=` in a content type.
fn charset_in(kind: &str) -> Option<&str> {
    let at = kind.to_ascii_lowercase().find("charset")? + "charset".len();
    let rest = kind[at..].trim_start().strip_prefix('=')?.trim_start();
    let rest = rest.trim_start_matches(['"', '\'']);
    let end = rest
        .find(|c: char| c.is_ascii_whitespace() || matches!(c, '"' | '\'' | ';' | '>' | '/'))
        .unwrap_or(rest.len());
    (end > 0).then(|| &rest[..end])
}

/// The character set a page's first `<meta>` tag about it names, as
/// `<meta charset>` or as `<meta http-equiv="Content-Type" content>`.
fn meta_charset(head: &[u8]) -> Option<&'static Encoding> {
    // The tag itself is ASCII in every set a page can say this way.
    let head: String = head
        .iter()
        .map(|b| if b.is_ascii() { char::from(*b) } else { '?' })
        .collect();
    let lower = head.to_ascii_lowercase();
    let mut at = 0;
    while let Some(found) = lower[at..].find('<') {
        let start = at + found;
        if lower[start..].starts_with("<!--") {
            at = start + lower[start..].find("-->")?;
            continue;
        }
        at = start + 1;
        if !lower[at..].starts_with("meta") {
            continue;
        }
        let end = start + lower[start..].find('>')?;
        let tag = &lower[start..end];
        at = end;
        // `charset` must be an attribute of its own, unless the tag stands for
        // the header: a description may well talk about character sets.
        let Some(name) = tag.find("charset") else {
            continue;
        };
        let own = tag[..name].matches(['"', '\'']).count().is_multiple_of(2);
        if (own || tag.contains("http-equiv"))
            && let Some(set) = charset_in(tag).and_then(named)
        {
            // A tag that could be read is not in UTF-16, whatever it says.
            return Some(set.output_encoding());
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use encoding_rs::{EUC_KR, GB18030, SHIFT_JIS, WINDOWS_1251};

    use super::*;

    fn page(set: &'static Encoding, meta: &str, title: &str) -> Vec<u8> {
        let page = format!("<html><head>{meta}<title>{title}</title></head></html>");
        let (bytes, _, lost) = set.encode(&page);
        assert!(!lost, "{title}");
        bytes.into_owned()
    }

    #[test]
    fn reads_a_page_by_its_header_or_its_meta_tag() {
        for (set, title) in [
            (WINDOWS_1252, "Café “Zürich”"),
            (SHIFT_JIS, "日本語のページ"),
            (WINDOWS_1251, "Русская страница"),
            (EUC_KR, "한국어 문서"),
            (GB18030, "中文网页"),
        ] {
            let name = set.name();
            let header = format!("text/html; charset=\"{name}\"");
            let bytes = page(set, "", title);
            assert!(decode(&bytes, Some(&header)).contains(title), "{name}");
            for meta in [
                format!("<meta charset='{name}'>"),
                format!(
                    "<!-- <meta charset=utf-8> --><meta http-equiv=\"Content-Type\" content=\"text/html; charset={name}\" />"
                ),
                format!("<meta name=\"viewport\" content=\"x\"><META CHARSET={name}>"),
            ] {
                let bytes = page(set, &meta, title);
                assert!(decode(&bytes, Some("text/html")).contains(title), "{meta}");
            }
        }
    }

    #[test]
    fn a_wrong_header_does_not_break_the_letters() {
        let bytes = page(UTF_8, "", "Grüße, 你好");
        for header in [
            "text/html; charset=iso-8859-1",
            "text/html; charset=nonsense",
            "text/html; charset=euc-kr",
        ] {
            assert!(
                decode(&bytes, Some(header)).contains("Grüße, 你好"),
                "{header}"
            );
        }
        let meta = "<meta charset=windows-1251>";
        let bytes = page(WINDOWS_1251, meta, "Русская страница");
        let text = decode(&bytes, Some("text/html; charset=utf-8"));
        assert!(text.contains("Русская страница"), "{text}");
    }

    #[test]
    fn a_page_that_says_nothing_is_utf_8_or_else_western() {
        assert_eq!(decode("Grüße".as_bytes(), None), "Grüße");
        assert_eq!(decode(b"Caf\xe9", None), "Café");
        assert_eq!(decode(b"\xef\xbb\xbfCaf\xc3\xa9", None), "Café");
        assert_eq!(
            decode(b"\xff\xfeA\0", Some("text/html; charset=utf-8")),
            "A"
        );
        assert_eq!(decode(b"", None), "");
        // One bad byte in a long page stays one bad byte.
        let mut bytes = "é".repeat(50).into_bytes();
        bytes.push(0xff);
        bytes.push(b'.');
        assert!(decode(&bytes, Some("text/html; charset=utf-8")).starts_with("éé"));
    }

    #[test]
    fn a_character_cut_off_at_the_end_is_left_out() {
        let bytes = "Grüße, 你好".as_bytes();
        assert_eq!(decode(&bytes[..bytes.len() - 1], None), "Grüße, 你");
        let (bytes, _, _) = SHIFT_JIS.encode("日本語");
        let cut = &bytes[..bytes.len() - 1];
        assert_eq!(decode(cut, Some("text/html; charset=shift_jis")), "日本");
    }
}
