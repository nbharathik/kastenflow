//! Git's settings file read as text, before git itself reads it: which of its
//! lines name a program to start or a file elsewhere to read. Lenient where
//! git is strict, so that nothing git would act on is missed.

/// One line of the file: `[section "sub"] key = value`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) struct Setting {
    section: String,
    sub: Option<String>,
    key: String,
    value: String,
}

impl Setting {
    /// Its name as git writes it, such as `filter.lfs.clean`.
    pub fn name(&self) -> String {
        match &self.sub {
            Some(sub) => format!("{}.{sub}.{}", self.section, self.key),
            None => format!("{}.{}", self.section, self.key),
        }
    }

    pub fn value(&self) -> &str {
        &self.value
    }

    /// Whether it can start a program, or have git read a file or folder
    /// that need not be in the vault.
    pub fn reaches_out(&self) -> bool {
        let section = self.section.to_ascii_lowercase();
        let key = self.key.to_ascii_lowercase();
        match section.as_str() {
            "include" | "includeif" | "filter" | "alias" | "pager" => true,
            "core" => match key.as_str() {
                // On or off, it is git's own; anything else is a program.
                "fsmonitor" => !["", "true", "false", "yes", "no", "on", "off", "0", "1"]
                    .contains(&self.value.to_ascii_lowercase().as_str()),
                "sshcommand" | "hookspath" | "pager" | "editor" | "askpass" | "gitproxy"
                | "worktree" | "excludesfile" | "attributesfile" => true,
                _ => false,
            },
            "credential" => key == "helper",
            "diff" => matches!(key.as_str(), "external" | "command" | "textconv"),
            "gpg" => key == "program" || key.ends_with("command"),
            "merge" => key == "driver",
            "sequence" => key == "editor",
            "interactive" => key == "difffilter",
            "difftool" | "mergetool" | "browser" | "man" => {
                matches!(key.as_str(), "cmd" | "path")
            }
            "trailer" => matches!(key.as_str(), "command" | "cmd"),
            "uploadpack" => key == "packobjectshook",
            "remote" => {
                matches!(key.as_str(), "uploadpack" | "receivepack" | "vcs")
                    || self.value.contains("::")
            }
            "submodule" => key == "update" && self.value.trim_start().starts_with('!'),
            _ => false,
        }
    }
}

/// The settings `text` holds, in order.
pub(super) fn read(text: &str) -> Vec<Setting> {
    let mut out = Vec::new();
    let mut section = (String::new(), None);
    for line in joined(text.trim_start_matches('\u{feff}')) {
        let mut rest = line.trim_start();
        while let Some(inner) = rest.strip_prefix('[') {
            let (name, after) = heading(inner);
            section = name;
            rest = after.trim_start();
        }
        if rest.is_empty() || rest.starts_with(['#', ';']) {
            continue;
        }
        let end = rest
            .find(|c: char| c == '=' || c == '#' || c == ';' || c.is_whitespace())
            .unwrap_or(rest.len());
        let (key, after) = rest.split_at(end);
        out.push(Setting {
            section: section.0.clone(),
            sub: section.1.clone(),
            key: key.to_owned(),
            value: match after.trim_start().strip_prefix('=') {
                Some(value) => plain_value(value.trim()),
                // A key alone says yes.
                None => "true".to_owned(),
            },
        });
    }
    out
}

/// `settings` as a file git reads.
pub(super) fn write<'a>(settings: impl Iterator<Item = &'a Setting>) -> String {
    let quoted = |text: &str| text.replace('\\', "\\\\").replace('"', "\\\"");
    let mut out = String::new();
    let mut under = None;
    for setting in settings {
        let place = (&setting.section, &setting.sub);
        if under != Some(place) {
            out += &match &setting.sub {
                Some(sub) => format!("[{} \"{}\"]\n", setting.section, quoted(sub)),
                None => format!("[{}]\n", setting.section),
            };
            under = Some(place);
        }
        let value = quoted(&setting.value)
            .replace('\n', "\\n")
            .replace('\t', "\\t");
        out += &format!("\t{} = \"{value}\"\n", setting.key);
    }
    out
}

/// The lines, each with the ones a `\` at its end draws in.
fn joined(text: &str) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    let mut open = false;
    for line in text.lines() {
        let line = line.trim_end_matches('\r');
        let slashes = line.chars().rev().take_while(|c| *c == '\\').count();
        let goes_on = slashes % 2 == 1;
        let kept = if goes_on {
            &line[..line.len() - 1]
        } else {
            line
        };
        match out.last_mut().filter(|_| open) {
            Some(before) => before.push_str(kept),
            None => out.push(kept.to_owned()),
        }
        open = goes_on;
    }
    out
}

/// The heading after its `[`, and what follows its `]`.
fn heading(text: &str) -> ((String, Option<String>), &str) {
    let mut name = String::new();
    let mut sub: Option<String> = None;
    let mut quoted = false;
    let mut chars = text.char_indices();
    let mut end = text.len();
    while let Some((at, c)) = chars.next() {
        match c {
            '\\' if quoted => {
                if let (Some(sub), Some((_, next))) = (&mut sub, chars.next()) {
                    sub.push(next);
                }
            }
            '"' => {
                quoted = !quoted;
                sub.get_or_insert_default();
            }
            ']' if !quoted => {
                end = at + 1;
                break;
            }
            _ => match &mut sub {
                Some(sub) if quoted => sub.push(c),
                _ if c.is_whitespace() => {}
                _ => name.push(c),
            },
        }
    }
    // The old way to write it: `[filter.lfs]`.
    if sub.is_none()
        && let Some((before, after)) = name.split_once('.')
    {
        sub = Some(after.to_owned());
        name = before.to_owned();
    }
    ((name, sub), &text[end..])
}

/// A value without its quotes, its escapes and a comment behind it.
fn plain_value(text: &str) -> String {
    let mut out = String::new();
    let mut quoted = false;
    // Spaces count only when something follows them.
    let mut spaces = String::new();
    let mut chars = text.chars();
    while let Some(c) = chars.next() {
        let c = match c {
            '"' => {
                quoted = !quoted;
                continue;
            }
            '#' | ';' if !quoted => break,
            '\\' => match chars.next() {
                Some('n') => '\n',
                Some('t') => '\t',
                Some(other) => other,
                None => break,
            },
            c if c.is_whitespace() && !quoted => {
                spaces.push(c);
                continue;
            }
            c => c,
        };
        out.push_str(&spaces);
        spaces.clear();
        out.push(c);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn found(text: &str) -> Vec<String> {
        read(text)
            .iter()
            .filter(|s| s.reaches_out())
            .map(Setting::name)
            .collect()
    }

    #[test]
    fn finds_what_starts_a_program_however_it_is_written() {
        for (text, name) in [
            ("[core]\n\tsshCommand = evil", "core.sshCommand"),
            ("[CORE] FSMONITOR=./x", "CORE.FSMONITOR"),
            ("[core] ; words\nhooks\\\nPath = x", "core.hooksPath"),
            ("\u{feff}[include]\npath = //server/share", "include.path"),
            (
                "[includeIf \"gitdir:a]b\"] path = x",
                "includeIf.gitdir:a]b.path",
            ),
            ("[filter \"lfs\"]\r\nclean = x\r\n", "filter.lfs.clean"),
            ("[filter.lfs]\nclean = x", "filter.lfs.clean"),
            ("[a][alias] st = !x", "alias.st"),
            (
                "[credential \"https://a.b\"]\nhelper = !x",
                "credential.https://a.b.helper",
            ),
            ("[remote \"o\"]\nurl = ext::sh -c x", "remote.o.url"),
        ] {
            assert_eq!(found(text), [name], "{text}");
        }
    }

    #[test]
    fn leaves_everyday_settings_alone() {
        let text = "[core]\nbare = false\nfsmonitor = true\nignorecase\n[user]\nname = \"A # B\" # me\n\
            [remote \"origin\"]\nurl = https://example.org/a.git\nfetch = +refs/heads/*:refs/remotes/origin/*\n\
            [branch \"main\"]\nmerge = refs/heads/main\n[merge]\nconflictStyle = diff3\n";
        assert_eq!(found(text), [""; 0]);
        let all = read(text);
        assert_eq!(all[3].value(), "A # B");
        assert_eq!(read(&write(all.iter())), all);
    }
}
