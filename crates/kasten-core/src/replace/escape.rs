//! Writing a replacement into a page so that it reads back as typed: in
//! prose its Markdown marks are escaped, in HTML its tags and entities are.

/// Whether `chars[at]`, an `&`, starts an entity such as `&amp;` or `&#35;`.
fn entity_at(chars: &[char], at: usize) -> bool {
    let name = chars[at + 1..]
        .iter()
        .take_while(|c| c.is_alphanumeric() || **c == '#')
        .count();
    name > 0 && chars.get(at + 1 + name) == Some(&';')
}

/// Which of `chars` stand in a web address: its marks are part of it.
fn in_address(chars: &[char]) -> Vec<bool> {
    let mut out = vec![false; chars.len()];
    let mut i = 0;
    while i < chars.len() {
        let starts = ["http://", "https://"]
            .iter()
            .any(|p| chars[i..].iter().take(p.len()).copied().eq(p.chars()));
        if starts && (i == 0 || !chars[i - 1].is_alphanumeric()) {
            while i < chars.len() && !chars[i].is_whitespace() {
                out[i] = true;
                i += 1;
            }
        } else {
            i += 1;
        }
    }
    out
}

/// `with` as Markdown prose. Marks that would format are escaped with a
/// backslash; an underscore inside a word is not one, nor is any mark of a
/// web address that may stand in one. What would start a list or a heading
/// depends on the text after it: see `marks::block_at`.
pub(super) fn prose(with: &str) -> String {
    let chars: Vec<char> = with.chars().collect();
    let address = in_address(&chars);
    let mut out = String::with_capacity(with.len() + 8);
    for (i, &c) in chars.iter().enumerate() {
        let inside_word = i > 0
            && chars[i - 1].is_alphanumeric()
            && chars.get(i + 1).is_some_and(|n| n.is_alphanumeric());
        let escape = match c {
            '\\' | '`' | '[' | ']' | '<' | '>' | '|' => true,
            '*' | '~' | '$' => !address[i],
            '_' => !inside_word && !address[i],
            '&' => entity_at(&chars, i),
            _ => false,
        };
        if escape {
            out.push('\\');
        }
        out.push(c);
    }
    out
}

/// A pipe in a row of a table ends the cell, also in code and formulas,
/// unless a backslash stands before it.
pub(super) fn in_row(with: &str) -> String {
    let mut out = String::with_capacity(with.len() + 2);
    let mut escaped = false;
    for c in with.chars() {
        if c == '|' && !escaped {
            out.push('\\');
        }
        escaped = c == '\\' && !escaped;
        out.push(c);
    }
    out
}

/// `with` as text inside HTML: tags and entities are escaped, Markdown
/// marks are left as they are.
pub(super) fn html(with: &str) -> String {
    let chars: Vec<char> = with.chars().collect();
    let mut out = String::with_capacity(with.len() + 8);
    for (i, &c) in chars.iter().enumerate() {
        match c {
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '&' if entity_at(&chars, i) => out.push_str("&amp;"),
            _ => out.push(c),
        }
    }
    out
}
