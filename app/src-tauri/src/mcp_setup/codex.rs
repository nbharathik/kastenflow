//! Codex's `config.toml`: the `kasten` server added or put right, every other line as it was. No TOML library is in the
//! stack, so the file is read as statements (a header, or a key with its whole value, which may run over several lines)
//! just far enough to find every way `mcp_servers.kasten` can be written: its own tables, a `kasten = { ... }` line under
//! `[mcp_servers]`, and dotted keys such as `mcp_servers.kasten.command = ...`. Whatever cannot be changed safely (the whole
//! of `mcp_servers` as one inline table) makes KastenFlow leave the file alone.

use super::edit::{Found, Launch};

/// A TOML basic string: quoted, with the backslash, the quote and control characters escaped (a Windows path is full of backslashes).
fn toml_string(text: &str) -> String {
    let mut out = String::from("\"");
    for c in text.chars() {
        match c {
            '\\' => out.push_str("\\\\"),
            '"' => out.push_str("\\\""),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if c.is_control() => out.push_str(&format!("\\u{:04X}", u32::from(c))),
            c => out.push(c),
        }
    }
    out.push('"');
    out
}

/// The server as Codex reads it from `config.toml`, told its vault through the environment.
pub fn codex_block(launch: &Launch) -> String {
    format!(
        "[mcp_servers.kasten]\ncommand = {}\nargs = [\"--mcp\"]\n\n[mcp_servers.kasten.env]\nKASTEN_VAULT = {}\n",
        toml_string(&launch.exe),
        toml_string(&launch.vault),
    )
}

const INLINE: &str = "writes all of mcp_servers as one inline table, which KastenFlow cannot change safely, so it left the file as it is. Add the kasten server yourself.";

/// One piece of the file.
enum Kind {
    /// A blank line; `comment` when it is a comment.
    Blank { comment: bool },
    /// A table header, as its dotted name.
    Header(Vec<String>),
    /// `key = value`: the key's full name (the table it is in, then the key), whatever lines the value takes.
    Key(Vec<String>),
}

struct Stmt {
    text: String,
    kind: Kind,
}

/// Splits a dotted name (`a."b.c".d`) into its parts, without quotes.
fn dotted(name: &str) -> Vec<String> {
    let mut parts = Vec::new();
    let mut part = String::new();
    let mut quote: Option<char> = None;
    for c in name.chars() {
        match (quote, c) {
            (Some(q), c) if c == q => quote = None,
            (Some(_), c) => part.push(c),
            (None, '"' | '\'') => quote = Some(c),
            (None, '.') => parts.push(std::mem::take(&mut part).trim().to_owned()),
            (None, c) => part.push(c),
        }
    }
    parts.push(part.trim().to_owned());
    parts
}

/// Where the first `=` outside quotes is.
fn equals(line: &str) -> Option<usize> {
    let mut quote: Option<char> = None;
    for (at, c) in line.char_indices() {
        match (quote, c) {
            (Some(q), c) if c == q => quote = None,
            (Some(_), _) => {}
            (None, '"' | '\'') => quote = Some(c),
            (None, '=') => return Some(at),
            (None, '#') => return None,
            _ => {}
        }
    }
    None
}

/// Whether `text` holds a whole value: every bracket closed and no multi-line string left open.
fn complete(text: &str) -> bool {
    let chars: Vec<char> = text.chars().collect();
    let mut depth = 0i32;
    let mut i = 0;
    while i < chars.len() {
        let c = chars[i];
        match c {
            '#' => {
                while i < chars.len() && chars[i] != '\n' {
                    i += 1;
                }
                continue;
            }
            '"' | '\'' if triple_at(&chars, i, c) => {
                i += 3;
                while i < chars.len() && !(chars[i] == c && triple_at(&chars, i, c)) {
                    if c == '"' && chars[i] == '\\' {
                        i += 1;
                    }
                    i += 1;
                }
                if i >= chars.len() {
                    return false;
                }
                i += 3;
                continue;
            }
            '"' | '\'' => {
                i += 1;
                while i < chars.len() && chars[i] != c && chars[i] != '\n' {
                    if c == '"' && chars[i] == '\\' {
                        i += 1;
                    }
                    i += 1;
                }
            }
            '[' | '{' => depth += 1,
            ']' | '}' => depth -= 1,
            _ => {}
        }
        i += 1;
    }
    depth <= 0
}

fn triple_at(chars: &[char], at: usize, q: char) -> bool {
    chars.get(at..at + 3) == Some(&[q, q, q][..])
}

/// The file as statements.
fn statements(text: &str) -> Vec<Stmt> {
    let mut out = Vec::new();
    let mut table: Vec<String> = Vec::new();
    let mut lines = text.split_inclusive('\n');
    while let Some(line) = lines.next() {
        let trimmed = line.trim();
        if trimmed.is_empty() || trimmed.starts_with('#') {
            out.push(Stmt {
                text: line.to_owned(),
                kind: Kind::Blank {
                    comment: !trimmed.is_empty(),
                },
            });
            continue;
        }
        if trimmed.starts_with('[') {
            let name = trimmed.trim_start_matches('[');
            let name = name.split(']').next().unwrap_or("");
            table = dotted(name);
            out.push(Stmt {
                text: line.to_owned(),
                kind: Kind::Header(table.clone()),
            });
            continue;
        }
        let mut whole = line.to_owned();
        while !complete(&whole) {
            match lines.next() {
                Some(more) => whole.push_str(more),
                None => break,
            }
        }
        let key = equals(&whole).map(|at| dotted(&whole[..at]));
        match key {
            Some(key) => {
                let mut full = table.clone();
                full.extend(key);
                out.push(Stmt {
                    text: whole,
                    kind: Kind::Key(full),
                });
            }
            // Not a key and value: left as it is.
            None => out.push(Stmt {
                text: whole,
                kind: Kind::Blank { comment: true },
            }),
        }
    }
    out
}

fn is_ours(path: &[String]) -> bool {
    path.len() >= 2 && path[0] == "mcp_servers" && path[1] == "kasten"
}

/// The file without KastenFlow's server, and that server's text; or why it cannot be told apart safely.
fn split(text: &str) -> Result<(String, String), String> {
    let all = statements(text);
    let mut mine = vec![false; all.len()];
    let mut inside = false;
    for (at, stmt) in all.iter().enumerate() {
        mine[at] = match &stmt.kind {
            Kind::Header(path) => {
                inside = is_ours(path);
                inside
            }
            Kind::Key(path) if path.len() == 1 && path[0] == "mcp_servers" => {
                return Err(INLINE.to_owned());
            }
            Kind::Key(path) => is_ours(path),
            Kind::Blank { .. } => inside,
        };
    }
    // The comments just above the next table (or at the end of the file) are that table's, not ours.
    let blank = |at: usize| matches!(all[at].kind, Kind::Blank { .. });
    let mut at = 0;
    while at < all.len() {
        if !(mine[at] && blank(at)) {
            at += 1;
            continue;
        }
        let start = at;
        while at < all.len() && mine[at] && blank(at) {
            at += 1;
        }
        if at == all.len() || !mine[at] {
            let comment =
                (start..at).find(|&j| matches!(all[j].kind, Kind::Blank { comment: true }));
            mine[comment.unwrap_or(at)..at].fill(false);
        }
    }
    let (mut rest, mut ours) = (String::new(), String::new());
    for (stmt, mine) in all.iter().zip(mine) {
        if mine {
            ours.push_str(&stmt.text)
        } else {
            rest.push_str(&stmt.text)
        }
    }
    Ok((rest, ours))
}

/// Whether Codex's file starts this program on this vault.
pub fn codex_found(text: Option<&str>, launch: &Launch) -> Found {
    let Ok((_, ours)) = split(text.unwrap_or("")) else {
        return Found::Other;
    };
    if ours.trim().is_empty() {
        Found::None
    } else if ours.replace("\r\n", "\n").trim() == codex_block(launch).trim() {
        Found::Same
    } else {
        Found::Other
    }
}

/// How the file ends its lines: what is added ends the same way.
fn eol_of(text: &str) -> &'static str {
    if text.contains("\r\n") { "\r\n" } else { "\n" }
}

/// Codex's file with KastenFlow's server replaced by `codex_block`, at the end; every other line as it was. A file that
/// writes `mcp_servers` in a form that cannot be changed safely is refused, with the reason.
pub fn codex_merge(text: Option<&str>, launch: &Launch) -> Result<String, String> {
    let (rest, _) = split(text.unwrap_or(""))?;
    let eol = eol_of(text.unwrap_or(""));
    let rest = rest.trim_end();
    let block = codex_block(launch).replace('\n', eol);
    Ok(if rest.is_empty() {
        block
    } else {
        format!("{rest}{eol}{eol}{block}")
    })
}

/// Codex's file without KastenFlow's server; every other line as it was.
pub fn codex_without(text: &str) -> Result<String, String> {
    let (rest, ours) = split(text)?;
    if ours.trim().is_empty() {
        return Ok(text.to_owned());
    }
    // The blank line that parted our tables from the rest goes with them.
    Ok(match rest.trim_end() {
        "" => String::new(),
        rest => format!("{rest}{}", eol_of(text)),
    })
}
