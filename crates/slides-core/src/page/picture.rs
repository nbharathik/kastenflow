//! The line of a picture in a page: `![words](address)` or `![[name.png]]`. It is read as the page editor reads it, and
//! written so that it reads back the same.

use super::is_remote;

const PICTURES: [&str; 7] = ["png", "jpg", "jpeg", "gif", "webp", "svg", "avif"];

/// Whether a file name is one of a picture.
fn is_picture(name: &str) -> bool {
    name.rsplit_once('.')
        .is_some_and(|(_, ext)| PICTURES.contains(&ext.to_ascii_lowercase().as_str()))
}

/// `%20` and the like as the letters they stand for, but for those an address keeps (`/`, `?`, `#` and so on). What is
/// no such code stays as it is written, and so does a text that would not be one any more.
fn decoded(text: &str) -> String {
    let bytes = text.as_bytes();
    let digit = |at: usize| {
        let found = char::from(*bytes.get(at)?).to_digit(16)?;
        u8::try_from(found).ok()
    };
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        match (bytes[i], digit(i + 1), digit(i + 2)) {
            (b'%', Some(high), Some(low)) => {
                let byte = high << 4 | low;
                if b";/?:@&=+$,#".contains(&byte) {
                    out.extend_from_slice(&bytes[i..i + 3]);
                } else {
                    out.push(byte);
                }
                i += 3;
            }
            (byte, ..) => {
                out.push(byte);
                i += 1;
            }
        }
    }
    String::from_utf8(out).unwrap_or_else(|_| text.to_owned())
}

/// The address at the start of `text`, which follows a link's `(`, and what comes after it. One in angle brackets may
/// hold spaces and parentheses; any other ends at a space, or at the `)` that closes the link. A mark of Markdown
/// (`\(`) and a code (`%20`) read as the letter they stand for, but in an address on the web.
fn address(text: &str) -> Option<(String, &str)> {
    let text = text.trim_start();
    let angled = text.starts_with('<');
    let mut found = String::new();
    let mut open = 0_usize;
    let mut chars = text.char_indices().skip(usize::from(angled)).peekable();
    let rest = loop {
        let (at, c) = chars.next()?;
        match c {
            '\\' => {
                if let Some((_, mark)) = chars.next_if(|(_, next)| next.is_ascii_punctuation()) {
                    found.push(mark);
                    continue;
                }
            }
            '>' if angled => break &text[at + 1..],
            ')' if !angled && open == 0 => break &text[at..],
            c if !angled && c.is_whitespace() => break &text[at..],
            '(' => open += 1,
            ')' => open = open.saturating_sub(1),
            _ => {}
        }
        found.push(c);
    };
    let found = if is_remote(&found) {
        found
    } else {
        decoded(&found)
    };
    Some((found, rest))
}

/// What stands between `![` and the `]` that closes it, and what comes after that. Brackets in pairs may stand inside.
fn words(text: &str) -> Option<(String, &str)> {
    let mut found = String::new();
    let mut open = 0_usize;
    let mut chars = text.char_indices().peekable();
    loop {
        let (at, c) = chars.next()?;
        match c {
            '\\' => {
                if let Some((_, mark)) = chars.next_if(|(_, next)| next.is_ascii_punctuation()) {
                    found.push(mark);
                    continue;
                }
            }
            ']' if open == 0 => return Some((found, &text[at + 1..])),
            '[' => open += 1,
            ']' => open -= 1,
            _ => {}
        }
        found.push(c);
    }
}

/// What comes after the `)` that closes a picture, with a title before it or none. Nothing else may stand there.
fn closed(rest: &str) -> Option<&str> {
    let mut chars = rest.trim_start().chars();
    let end = match chars.next()? {
        ')' => return Some(chars.as_str()),
        mark @ ('"' | '\'') => mark,
        '(' => ')',
        _ => return None,
    };
    while let Some(c) = chars.next() {
        if c == '\\' {
            chars.next();
        } else if c == end {
            return chars.as_str().trim_start().strip_prefix(')');
        }
    }
    None
}

/// Whether `text` is how the page editor writes a picture's size: a number with two decimals.
fn is_size(text: &str) -> bool {
    text.split_once('.').is_some_and(|(whole, part)| {
        part.len() == 2
            && !whole.is_empty()
            && (whole.bytes().chain(part.bytes())).all(|b| b.is_ascii_digit())
    })
}

/// The words of a picture without its size, which the page keeps in their place, and behind the title of an animation.
fn without_size(words: String, src: &str) -> String {
    if is_size(&words) {
        return String::new();
    }
    match words.rsplit_once('|') {
        Some((title, size)) if is_size(size) && src.ends_with(".animation.svg") => title.to_owned(),
        _ => words,
    }
}

/// `![[name.png]]`: a name alone is a picture in `assets/`. What stands behind a bar is its words, or how wide it is.
fn by_name(inner: &str) -> Option<(String, String)> {
    let (name, more) = inner.split_once('|').unwrap_or((inner, ""));
    let (name, more) = (name.trim(), more.trim());
    if !is_picture(name) {
        return None;
    }
    let wide = more.bytes().all(|b| b.is_ascii_digit() || b == b'x');
    let words = if wide { "" } else { more };
    let src = if !name.contains('/') {
        format!("assets/{name}")
    } else if name.starts_with("assets/") || name.starts_with(['.', '/']) {
        name.to_owned()
    } else {
        // From the vault's top: without the `/` it would be one from the page's folder.
        format!("/{name}")
    };
    Some((words.to_owned(), src))
}

/// The picture `text` begins with: its words, its address (a title after the address is left off), and what comes after it.
pub fn picture_at(text: &str) -> Option<(String, String, &str)> {
    if let Some((inner, rest)) = text.strip_prefix("![[").and_then(|t| t.split_once("]]")) {
        let (words, src) = by_name(inner)?;
        return Some((words, src, rest));
    }
    let (words, rest) = words(text.strip_prefix("![")?)?;
    let (src, rest) = address(rest.strip_prefix('(')?)?;
    let rest = closed(rest)?;
    (!src.is_empty()).then(|| (without_size(words, &src), src, rest))
}

/// A picture alone on its line: its words and its address. Two pictures on a line, or words after one, are a paragraph.
pub fn picture_of(line: &str) -> Option<(String, String)> {
    let (words, src, rest) = picture_at(line.trim())?;
    rest.is_empty().then_some((words, src))
}

/// The line of the picture at `src` (`assets/My plan (2).png`), which reads back as that picture with those words.
pub fn picture_line(words: &str, src: &str) -> String {
    let mut said = String::with_capacity(words.len());
    for c in words.chars() {
        if matches!(c, '[' | ']' | '\\') {
            said.push('\\');
        }
        said.push(if c.is_whitespace() { ' ' } else { c });
    }
    if is_remote(src) {
        return format!("![{said}]({src})");
    }
    let plain = |c: char| !c.is_whitespace() && !matches!(c, '(' | ')' | '<' | '>' | '\\');
    // A `%` that is part of the name must not be taken for a code.
    let coded = src.replace('%', "%25");
    let src = if decoded(src) == src { src } else { &coded };
    if src.chars().all(plain) {
        return format!("![{said}]({src})");
    }
    let src = src.replace('\\', "\\\\").replace('>', "\\>");
    format!("![{said}](<{src}>)")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn read(line: &str) -> Option<(String, String)> {
        picture_of(line)
    }

    fn src(line: &str) -> String {
        read(line).unwrap_or_else(|| panic!("no picture: {line}")).1
    }

    #[test]
    fn reads_an_address_as_the_page_writes_it() {
        assert_eq!(src("![A](../assets/a.png)"), "../assets/a.png");
        assert_eq!(
            src("![A](../assets/My%20plan.png)"),
            "../assets/My plan.png"
        );
        assert_eq!(
            src("![A](<../assets/My plan (2).png>)"),
            "../assets/My plan (2).png"
        );
        assert_eq!(src("![A](a_(1).png)"), "a_(1).png");
        assert_eq!(src(r"![A](a\(1\).png)"), "a(1).png");
        assert_eq!(src("![A](bild-gr%C3%B6%C3%9Fe.jpg)"), "bild-größe.jpg");
        assert_eq!(src("![A](100%.png)"), "100%.png");
        assert_eq!(src("![A](a%2Fb%23c.png)"), "a%2Fb%23c.png");
        let web = "https://example.org/a%20b.png?w=1&h=(2)";
        assert_eq!(src(&format!("![A]({web})")), web);
    }

    #[test]
    fn leaves_the_title_off_and_takes_nothing_else_for_a_picture() {
        for title in [
            "\"A title\"",
            "'A title'",
            "(A title)",
            r#""A \"title\" (2)""#,
        ] {
            assert_eq!(src(&format!("![A](a.png {title})")), "a.png", "{title}");
        }
        for line in [
            "![A](a.png) and ![B](b.png)",
            "![A](a.png) (here)",
            "![A](a.png 300)",
            "![A](a b.png)",
            "![A]()",
            "![A] (a.png)",
            "![A](a.png",
            "![A(a.png)",
            "[A](a.png)",
        ] {
            assert_eq!(read(line), None, "{line}");
        }
    }

    #[test]
    fn a_size_is_not_what_a_picture_says() {
        let words = |line: &str| read(line).unwrap_or_else(|| panic!("no picture: {line}")).0;
        assert_eq!(words("![1.50](a.png)"), "");
        assert_eq!(words("![A wave|0.75](a.animation.svg)"), "A wave");
        assert_eq!(words("![A wave|0.75](a.png)"), "A wave|0.75");
        assert_eq!(words("![Version 1.50](a.png)"), "Version 1.50");
        assert_eq!(words(r"![Figure 1 \[left\]](a.png)"), "Figure 1 [left]");
        assert_eq!(words("![Figure [left]](a.png)"), "Figure [left]");
    }

    #[test]
    fn a_name_in_double_brackets_is_a_picture_in_assets() {
        let some = |words: &str, src: &str| Some((words.to_owned(), src.to_owned()));
        assert_eq!(read("![[My plan.PNG]]"), some("", "assets/My plan.PNG"));
        assert_eq!(read("![[plan.png|300]]"), some("", "assets/plan.png"));
        assert_eq!(read("![[plan.png|300x200]]"), some("", "assets/plan.png"));
        assert_eq!(
            read("![[plan.png|The plan]]"),
            some("The plan", "assets/plan.png")
        );
        assert_eq!(
            read("![[assets/old/plan.png]]"),
            some("", "assets/old/plan.png")
        );
        assert_eq!(
            read("![[projects/trip/plan.png]]"),
            some("", "/projects/trip/plan.png")
        );
        assert_eq!(read("![[Plan]]"), None);
        assert_eq!(read("![[plan.pdf]]"), None);
        assert_eq!(read("![[a.png]] and ![[b.png]]"), None);
    }

    #[test]
    fn what_is_written_reads_back() {
        for path in [
            "assets/a.png",
            "assets/My plan (2).png",
            "assets/bild-größe.jpg",
            "assets/a%20b.png",
            "assets/100%.png",
            r"assets/a\b.png",
            "https://example.org/a%20b.png",
        ] {
            for said in ["", "A plan", r"Figure [1] \ left"] {
                let line = picture_line(said, path);
                let back = read(&line).unwrap_or_else(|| panic!("no picture: {line}"));
                assert_eq!(back, (said.to_owned(), path.to_owned()), "{line}");
            }
        }
        assert_eq!(picture_line("A", "assets/a.png"), "![A](assets/a.png)");
        assert_eq!(picture_line("", "assets/a b.png"), "![](<assets/a b.png>)");
    }
}
