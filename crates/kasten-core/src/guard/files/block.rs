//! A part of a text file that is KastenFlow's, between two marker lines.
//! Everything else in the file is the person's and stays byte for byte. A
//! line inside the part that KastenFlow never wrote is the person's too: when
//! a marker was lost or doubled (a merge, a slip while editing), their own
//! lines may have ended up inside it.

pub(super) struct Block {
    pub begin: &'static str,
    pub end: &'static str,
    pub body: &'static str,
}

/// A text with the part taken out of it.
struct Taken<'a> {
    before: Vec<&'a str>,
    /// The person's lines that stood inside the part.
    kept: Vec<&'a str>,
    after: Vec<&'a str>,
    /// The part's last line ended in a line break.
    broken: bool,
}

/// The text without a byte order mark, and the mark.
pub(super) fn bom(text: &str) -> (&str, &str) {
    match text.strip_prefix('\u{feff}') {
        Some(rest) => ("\u{feff}", rest),
        None => ("", text),
    }
}

/// The line break the file uses.
pub(super) fn line_break(text: &str) -> &'static str {
    if text.contains("\r\n") { "\r\n" } else { "\n" }
}

pub(super) fn without_break(text: &str) -> &str {
    let text = text.strip_suffix('\n').unwrap_or(text);
    text.strip_suffix('\r').unwrap_or(text)
}

fn blank(line: &str) -> bool {
    line.trim().is_empty()
}

impl Block {
    fn marker(&self, line: &str) -> bool {
        self.begins(line) || line.trim() == self.end
    }

    fn begins(&self, line: &str) -> bool {
        line.trim() == self.begin
    }

    fn wrote(&self, line: &str) -> bool {
        let line = line.trim_end();
        self.body.lines().any(|ours| ours.trim_end() == line)
    }

    /// The part as it is written, without a line break at its end.
    pub(super) fn text(&self, eol: &str) -> String {
        let mut lines = vec![self.begin];
        lines.extend(self.body.lines());
        lines.push(self.end);
        lines.join(eol)
    }

    /// The lines among `lines` KastenFlow never wrote, with the blank lines between them.
    fn theirs<'a>(&self, lines: &[&'a str]) -> Vec<&'a str> {
        let mut out: Vec<&str> = Vec::new();
        let mut gap: Vec<&str> = Vec::new();
        for line in lines {
            if blank(line) {
                gap.push(line);
            } else if self.wrote(line) {
                gap.clear();
                // What comes next is not next to what was kept.
                if out.last().is_some_and(|last| !blank(last)) {
                    gap.push("\n");
                }
            } else {
                if !out.is_empty() {
                    out.append(&mut gap);
                }
                gap.clear();
                out.push(line);
            }
        }
        out
    }

    /// How many of `lines`, from the first on, are KastenFlow's: a run that ends in one of its lines.
    fn run<'a>(&self, lines: impl Iterator<Item = &'a &'a str>) -> usize {
        let mut long = 0;
        for (at, line) in lines.enumerate() {
            if self.marker(line) {
                break;
            }
            if blank(line) {
                continue;
            }
            if !self.wrote(line) {
                break;
            }
            long = at + 1;
        }
        long
    }

    fn take_out<'a>(&self, text: &'a str) -> Option<Taken<'a>> {
        let lines: Vec<&str> = text.split_inclusive('\n').collect();
        let first = lines.iter().position(|line| self.marker(line))?;
        let mut taken = Taken {
            before: lines[..first].to_vec(),
            kept: Vec::new(),
            after: Vec::new(),
            broken: true,
        };
        let mut at = first;
        while at < lines.len() {
            let line = lines[at];
            if !self.marker(line) {
                taken.after.push(line);
                at += 1;
                continue;
            }
            let mut last = at;
            if self.begins(line) {
                let next = (at + 1..lines.len()).find(|i| self.marker(lines[*i]));
                match next.filter(|i| !self.begins(lines[*i])) {
                    Some(end) => {
                        let theirs = self.theirs(&lines[at + 1..end]);
                        if taken.after.is_empty() {
                            taken.kept.extend(theirs);
                        } else {
                            taken.after.extend(theirs);
                        }
                        last = end;
                    }
                    // The end is lost: only what is surely KastenFlow's goes.
                    None => last = at + self.run(lines[at + 1..].iter()),
                }
            } else {
                // The beginning is lost.
                let above = if taken.after.is_empty() {
                    &mut taken.before
                } else {
                    &mut taken.after
                };
                let ours = self.run(above.iter().rev());
                above.truncate(above.len() - ours);
            }
            taken.broken = lines[last].ends_with('\n');
            at = last + 1;
        }
        Some(taken)
    }

    pub(super) fn is_in(&self, text: &str) -> bool {
        text.lines().any(|line| self.marker(line))
    }

    /// `text` with the part as it should be: where it stands, or at the end.
    pub(super) fn with(&self, text: &str) -> String {
        let (mark, text) = bom(text);
        let eol = line_break(text);
        let block = self.text(eol);
        let Some(taken) = self.take_out(text) else {
            // A file that ends without a line break keeps that, so that
            // taking the part out again gives back the same bytes.
            return if text.is_empty() {
                format!("{mark}{block}{eol}")
            } else if text.ends_with('\n') {
                format!("{mark}{text}{eol}{block}{eol}")
            } else {
                format!("{mark}{text}{eol}{eol}{block}")
            };
        };
        let mut out = format!("{mark}{}", taken.before.concat());
        if !out.is_empty() && !out.ends_with('\n') && out != mark {
            out.push_str(eol);
        }
        out.push_str(&block);
        if taken.broken || !taken.kept.is_empty() || !taken.after.is_empty() {
            out.push_str(eol);
        }
        if !taken.kept.is_empty() {
            out.push_str(eol);
            out.push_str(&taken.kept.concat());
            if !out.ends_with('\n') {
                out.push_str(eol);
            }
        }
        out.push_str(&taken.after.concat());
        out
    }

    /// `text` as it was before the part was added.
    pub(super) fn without(&self, text: &str) -> String {
        let (mark, text) = bom(text);
        let Some(taken) = self.take_out(text) else {
            return format!("{mark}{text}");
        };
        let before = taken.before.concat();
        let after = format!("{}{}", taken.kept.concat(), taken.after.concat());
        let mut above = before.as_str();
        if after.is_empty() && !taken.broken {
            above = without_break(without_break(above));
        } else if without_break(above).ends_with('\n') {
            // The blank line that set the part off.
            above = without_break(above);
        }
        format!("{mark}{above}{after}")
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const BLOCK: Block = Block {
        begin: "<!-- b -->",
        end: "<!-- e -->",
        body: "one\n\ntwo",
    };

    #[test]
    fn adding_and_taking_out_gives_back_every_byte() {
        for text in [
            "",
            "\n",
            "\n\n",
            "mine",
            "mine\n",
            "mine\n\n",
            "mine\n\n\n",
            "mine\r\nmore\r\n",
            "mine\r\nmore",
            "\u{feff}mine\n",
            "\u{feff}mine",
            "a\r\nb\n",
            "  indented \t\n\ttab  ",
        ] {
            let with = BLOCK.with(text);
            assert_eq!(BLOCK.with(&with), with, "written once: {text:?}");
            assert_eq!(BLOCK.without(&with), text, "{with:?}");
        }
    }

    #[test]
    fn an_old_part_is_renewed_where_it_stands() {
        let old = "top\n\n<!-- b -->\none\n<!-- e -->\n\nbottom";
        let new = BLOCK.with(old);
        assert_eq!(new, "top\n\n<!-- b -->\none\n\ntwo\n<!-- e -->\n\nbottom");
        assert_eq!(BLOCK.without(&new), "top\n\nbottom");
    }

    #[test]
    fn broken_markers_never_cost_a_line_of_the_persons() {
        for text in [
            "<!-- b -->\none\n\ntwo\nmine 1\n\nmine 2\n",
            "mine 1\none\n\ntwo\n<!-- e -->\nmine 2\n",
            "<!-- b -->\none\nmine 1\n<!-- b -->\none\n\ntwo\n<!-- e -->\nmine 2",
            "<!-- b -->\none\n\ntwo\n<!-- e -->\nmine 1\n<!-- b -->\none\nmine 2\n<!-- e -->\n",
            "<!-- e -->\nmine 1\n<!-- b -->\nmine 2",
            "<!-- b -->\n<!-- b -->\nmine 1\n<!-- e -->\n<!-- e -->\nmine 2\n",
            "mine 1<!-- b -->\nmine 2",
        ] {
            let with = BLOCK.with(text);
            for (what, out) in [("with", &with), ("without", &BLOCK.without(text))] {
                assert!(
                    out.contains("mine 1") && out.contains("mine 2"),
                    "{what} {text:?}: {out:?}"
                );
            }
            assert_eq!(BLOCK.with(&with), with, "settled: {text:?}");
            let markers = |mark: &str| with.lines().filter(|line| *line == mark).count();
            assert_eq!((markers("<!-- b -->"), markers("<!-- e -->")), (1, 1));
        }
    }
}
