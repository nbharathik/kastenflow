//! A command line taken apart: the single commands in it, their words, and
//! the files their output goes to. Only as much of each shell's grammar as an
//! ordinary command uses; what is not understood is left out, never an error.

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum Grammar {
    /// Bash and its kin.
    Sh,
    PowerShell,
    /// The old Windows prompt, `cmd /c …`.
    Cmd,
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub(super) struct Word {
    pub text: String,
    /// Part of it is known only when it runs (a variable, another command's output).
    pub open: bool,
}

/// One command.
#[derive(Debug, Clone, Default)]
pub(super) struct Simple {
    pub words: Vec<Word>,
    /// The files its output is sent to.
    pub writes: Vec<Word>,
    /// The text handed to it in place (a here-document).
    pub fed: Option<String>,
    /// It reads what the command before it wrote.
    pub piped: bool,
    /// How many brackets it stands in: `cd` in one ends with it.
    pub depth: usize,
}

#[derive(Default)]
pub(super) struct Split {
    pub commands: Vec<Simple>,
    /// The commands inside `$(…)`, each a line of its own.
    pub nested: Vec<String>,
}

/// What the next word is.
#[derive(Clone, Copy, PartialEq)]
enum Next {
    Word,
    Output,
    /// A file that is only read.
    Input,
    /// Text the command is given (`<<<`).
    Text,
    /// The line that ends a here-document; the tabs before it do not count.
    End,
}

struct Reader<'a> {
    text: Vec<char>,
    at: usize,
    shell: Grammar,
    known: &'a dyn Fn(&str) -> Option<String>,
    out: Split,
    now: Simple,
    word: Option<Word>,
    /// The word has a quote in it, so `2` in it is no file number.
    quoted: bool,
    next: Next,
    /// Here-documents whose text begins on the next line, with the command each is for.
    waiting: Vec<(usize, String)>,
}

/// Takes `text` apart. `known` gives the value of a variable, where it is known.
pub(super) fn split(text: &str, shell: Grammar, known: &dyn Fn(&str) -> Option<String>) -> Split {
    let mut reader = Reader {
        text: text.chars().collect(),
        at: 0,
        shell,
        known,
        out: Split::default(),
        now: Simple::default(),
        word: None,
        quoted: false,
        next: Next::Word,
        waiting: Vec::new(),
    };
    while let Some(c) = reader.peek(0) {
        reader.step(c);
    }
    reader.end_command(false);
    reader.out
}

impl Reader<'_> {
    fn peek(&self, ahead: usize) -> Option<char> {
        self.text.get(self.at + ahead).copied()
    }

    fn is(&self, ahead: usize, c: char) -> bool {
        self.peek(ahead) == Some(c)
    }

    fn word(&mut self) -> &mut Word {
        self.word.get_or_insert_with(Word::default)
    }

    fn push(&mut self, c: char) {
        self.word().text.push(c);
    }

    fn step(&mut self, c: char) {
        let sh = self.shell == Grammar::Sh;
        let ps = self.shell == Grammar::PowerShell;
        self.at += 1;
        match c {
            '\\' if sh => match self.peek(0) {
                Some('\n') => self.at += 1,
                Some(next) => {
                    self.push(next);
                    self.quoted = true;
                    self.at += 1;
                }
                None => {}
            },
            '`' if ps => self.escaped(),
            '^' if self.shell == Grammar::Cmd => self.escaped(),
            '`' if sh => {
                let inner = self.until('`');
                self.nest(inner);
            }
            '\'' if self.shell != Grammar::Cmd => self.single(),
            '"' => self.double(),
            '@' if ps && self.word.is_none() && self.here_string() => {}
            '$' if self.shell != Grammar::Cmd => self.dollar(),
            '%' if self.shell == Grammar::Cmd => self.percent(),
            '~' if self.word.is_none() && matches!(self.peek(0), None | Some('/' | '\\' | ' ')) => {
                self.variable("HOME", "~");
            }
            '#' if self.word.is_none() && self.shell != Grammar::Cmd => {
                while self.peek(0).is_some_and(|c| c != '\n') {
                    self.at += 1;
                }
            }
            '>' if !self.in_test() => self.output(),
            '<' if !self.in_test() => self.input(),
            '&' if sh && self.is(0, '>') => {
                self.end_word();
                self.at += 1;
                self.output();
            }
            '|' | '&' => {
                let twice = self.is(0, c);
                self.at += usize::from(twice || (c == '|' && self.is(0, '&')));
                self.end_command(c == '|' && !twice);
            }
            '\n' => {
                self.end_command(false);
                self.here_documents();
            }
            ';' if self.shell != Grammar::Cmd => self.end_command(false),
            '{' | '}' if ps => self.end_command(false),
            '(' => {
                self.end_command(false);
                self.now.depth += 1;
            }
            ')' => {
                self.end_command(false);
                self.now.depth = self.now.depth.saturating_sub(1);
            }
            c if c.is_whitespace() => self.end_word(),
            c => self.push(c),
        }
    }

    /// In `[[ a > b ]]` nothing is written.
    fn in_test(&self) -> bool {
        self.shell == Grammar::Sh && self.now.words.first().is_some_and(|w| w.text == "[[")
    }

    fn escaped(&mut self) {
        if let Some(next) = self.peek(0) {
            self.at += 1;
            if next != '\n' {
                self.push(next);
            }
        }
    }

    fn until(&mut self, end: char) -> String {
        let from = self.at;
        while self.peek(0).is_some_and(|c| c != end) {
            self.at += 1;
        }
        let inner = self.text[from..self.at].iter().collect();
        self.at += 1;
        inner
    }

    fn single(&mut self) {
        self.quoted = true;
        let inner = self.until('\'');
        self.word().text.push_str(&inner);
        // Two in a row are one quote inside the text.
        while self.shell == Grammar::PowerShell && self.is(0, '\'') {
            self.at += 1;
            let more = self.until('\'');
            self.push('\'');
            self.word().text.push_str(&more);
        }
    }

    fn double(&mut self) {
        self.quoted = true;
        self.word();
        while let Some(c) = self.peek(0) {
            self.at += 1;
            match (c, self.shell) {
                ('"', _) => return,
                ('\\', Grammar::Sh) => match self.peek(0) {
                    Some(next @ ('"' | '\\' | '$' | '`')) => {
                        self.at += 1;
                        self.push(next);
                    }
                    Some('\n') => self.at += 1,
                    _ => self.push('\\'),
                },
                ('`', Grammar::PowerShell) => self.escaped(),
                ('`', Grammar::Sh) => {
                    let inner = self.until('`');
                    self.nest(inner);
                }
                ('$', Grammar::Sh | Grammar::PowerShell) => self.dollar(),
                ('%', Grammar::Cmd) => self.percent(),
                _ => self.push(c),
            }
        }
    }

    /// PowerShell's `@' … '@`: text over several lines.
    fn here_string(&mut self) -> bool {
        let Some(quote @ ('\'' | '"')) = self.peek(0) else {
            return false;
        };
        let rest: String = self.text[self.at + 1..].iter().collect();
        if !rest.trim_start_matches([' ', '\r']).starts_with('\n') {
            return false;
        }
        let end = format!("\n{quote}@");
        let long = rest.find(&end).unwrap_or(rest.len());
        self.word().text.push_str(rest[..long].trim_start());
        self.quoted = true;
        let past = rest[..long].chars().count() + 1 + end.len();
        self.at = (self.at + past).min(self.text.len());
        true
    }

    fn nest(&mut self, inner: String) {
        self.word().open = true;
        self.word().text.push('$');
        self.out.nested.push(inner);
    }

    /// After a `$`.
    fn dollar(&mut self) {
        match self.peek(0) {
            Some('(') => {
                let sum = self.is(1, '(');
                let inner = self.brackets();
                if sum && self.shell == Grammar::Sh {
                    self.word().open = true;
                    self.push('$');
                } else {
                    self.nest(inner);
                }
            }
            Some('{') => {
                self.at += 1;
                let name = self.until('}');
                self.variable(&name, "$");
            }
            Some(quote @ ('\'' | '"')) if self.word.is_none() => {
                // `$'…'` is a quoted text; the quote itself comes next.
                let _ = quote;
            }
            Some(c) if c.is_alphanumeric() || matches!(c, '_' | '@' | '*' | '?' | '#' | '!') => {
                let mut name = String::new();
                while let Some(c) = self.peek(0) {
                    let more = c.is_alphanumeric()
                        || c == '_'
                        || (c == ':' && self.shell == Grammar::PowerShell);
                    if !more && !name.is_empty() {
                        break;
                    }
                    name.push(c);
                    self.at += 1;
                    if !more {
                        break;
                    }
                }
                self.variable(&name, "$");
            }
            _ => self.push('$'),
        }
    }

    /// Cmd's `%NAME%`.
    fn percent(&mut self) {
        let rest = &self.text[self.at..];
        match rest.iter().position(|c| *c == '%') {
            Some(end) if end > 0 && !rest[..end].iter().any(|c| c.is_whitespace()) => {
                let name = self.until('%');
                self.variable(&name, "$");
            }
            _ => self.push('%'),
        }
    }

    fn variable(&mut self, name: &str, instead: &str) {
        let name = name.strip_prefix("env:").unwrap_or(name);
        match (self.known)(name) {
            Some(value) => self.word().text.push_str(&value),
            None => {
                self.word().open = true;
                self.word().text.push_str(instead);
            }
        }
    }

    /// The text in the brackets that open here, quotes in it minded.
    fn brackets(&mut self) -> String {
        let from = self.at + 1;
        let mut deep = 0usize;
        let mut quote = None;
        while let Some(c) = self.peek(0) {
            match (c, quote) {
                ('\\', _) if self.shell == Grammar::Sh && quote != Some('\'') => self.at += 1,
                (c, Some(open)) if c == open => quote = None,
                (_, Some(_)) => {}
                ('\'' | '"', None) => quote = Some(c),
                ('(', None) => deep += 1,
                (')', None) => {
                    deep -= 1;
                    if deep == 0 {
                        break;
                    }
                }
                _ => {}
            }
            self.at += 1;
        }
        let to = self.at.min(self.text.len());
        self.at = to + 1;
        self.text[from.min(to)..to].iter().collect()
    }

    /// After a `>`.
    fn output(&mut self) {
        // `2>` and `*>`: which output, not a word.
        let number = |word: &Word| {
            word.text == "*"
                || (!word.text.is_empty() && word.text.bytes().all(|b| b.is_ascii_digit()))
        };
        if !self.quoted && self.word.as_ref().is_some_and(number) {
            self.word = None;
        }
        self.end_word();
        if self.is(0, '(') {
            let inner = self.brackets();
            self.out.nested.push(inner);
            return;
        }
        if matches!(self.peek(0), Some('>' | '|')) {
            self.at += 1;
        }
        if self.is(0, '&') {
            self.at += 1;
            // `2>&1` sends one output to another, not to a file.
            if self.peek(0).is_some_and(|c| c.is_ascii_digit() || c == '-') {
                self.at += 1;
                return;
            }
        }
        self.next = Next::Output;
    }

    /// After a `<`.
    fn input(&mut self) {
        self.end_word();
        if self.is(0, '(') {
            let inner = self.brackets();
            self.out.nested.push(inner);
            return;
        }
        self.next = Next::Input;
        if self.shell != Grammar::Sh {
            return;
        }
        if self.is(0, '<') && self.is(1, '<') {
            self.at += 2;
            self.next = Next::Text;
        } else if self.is(0, '<') {
            self.at += 1 + usize::from(self.is(1, '-'));
            self.next = Next::End;
        } else if self.is(0, '>') {
            self.at += 1;
            self.next = Next::Output;
        } else if self.is(0, '&') {
            self.at += 1;
        }
    }

    fn end_word(&mut self) {
        self.quoted = false;
        let Some(word) = self.word.take() else {
            return;
        };
        match self.next {
            Next::Word => self.now.words.push(word),
            Next::Output => self.now.writes.push(word),
            Next::Input => {}
            Next::Text => self.now.fed = Some(word.text),
            Next::End => self.waiting.push((self.out.commands.len(), word.text)),
        }
        self.next = Next::Word;
    }

    fn end_command(&mut self, piped: bool) {
        self.end_word();
        self.next = Next::Word;
        let depth = self.now.depth;
        let done = std::mem::take(&mut self.now);
        if !(done.words.is_empty() && done.writes.is_empty()) {
            self.out.commands.push(done);
        }
        self.now.depth = depth;
        self.now.piped = piped;
    }

    fn here_documents(&mut self) {
        for (command, end) in std::mem::take(&mut self.waiting) {
            let mut text = String::new();
            while self.at < self.text.len() {
                let mut line = self.until('\n');
                if line.trim_start_matches('\t').trim_end_matches('\r') == end {
                    break;
                }
                line.push('\n');
                text.push_str(&line);
            }
            if let Some(command) = self.out.commands.get_mut(command) {
                command.fed = Some(text);
            }
        }
    }
}
