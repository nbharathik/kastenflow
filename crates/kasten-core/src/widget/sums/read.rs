//! A formula's text as a tree. From the loosest to the tightest: comparing,
//! `+ -`, `* / %`, a minus sign, `^` (which goes from the right).

use super::{MAX_LENGTH, MAX_LEVELS, Value};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum Op {
    Add,
    Sub,
    Mul,
    Div,
    Rest,
    Pow,
    Same,
    Differs,
    Less,
    AtMost,
    More,
    AtLeast,
}

#[derive(Debug, Clone, PartialEq)]
pub(super) enum Expr {
    Value(Value),
    Name(String),
    Column(String, String),
    Minus(Box<Expr>),
    Two(Op, Box<Expr>, Box<Expr>),
    Call(&'static str, Vec<Expr>),
}

/// The functions, with the fewest and the most values each takes.
const FUNCTIONS: [(&str, usize, usize); 15] = [
    ("min", 1, usize::MAX),
    ("max", 1, usize::MAX),
    ("sum", 1, usize::MAX),
    ("average", 1, usize::MAX),
    ("count", 1, usize::MAX),
    ("round", 1, 2),
    ("floor", 1, 1),
    ("ceil", 1, 1),
    ("abs", 1, 1),
    ("sqrt", 1, 1),
    ("if", 3, 3),
    ("if_empty", 2, 2),
    ("days_until", 1, 1),
    ("days_since", 1, 1),
    ("payment", 3, 3),
];

/// The functions that take a column of a table.
fn takes_columns(name: &str) -> bool {
    matches!(name, "min" | "max" | "sum" | "average" | "count")
}

#[derive(Debug, Clone, PartialEq)]
enum Token {
    Number(f64),
    Text(String),
    Word(String),
    Sign(&'static str),
}

const SIGNS: [&str; 16] = [
    "!=", "<=", ">=", "<", ">", "=", "+", "-", "*", "/", "%", "^", "(", ")", ",", ".",
];

fn is_word(c: char) -> bool {
    c.is_alphanumeric() || c == '_'
}

/// The bytes of `text` as long as its letters pass `test`.
fn run(text: &str, test: impl Fn(char) -> bool) -> usize {
    text.find(|c| !test(c)).unwrap_or(text.len())
}

fn tokens(source: &str) -> Result<Vec<Token>, String> {
    let mut out = Vec::new();
    let mut rest = source.trim_start();
    while let Some(first) = rest.chars().next() {
        let digit = |c: char| c.is_ascii_digit();
        let tail = &rest[first.len_utf8()..];
        let used = if first == '"' || first == '\'' {
            let end = tail
                .find(first)
                .ok_or("A text in the formula has no closing quote")?;
            out.push(Token::Text(tail[..end].to_owned()));
            end + 2
        } else if digit(first) || (first == '.' && tail.starts_with(digit)) {
            let whole = run(rest, digit);
            let word = run(rest, is_word);
            if word > whole && whole > 0 {
                // A name may begin with a digit: `2026_goal`.
                out.push(Token::Word(rest[..word].to_lowercase()));
                word
            } else {
                let part = rest[whole..].strip_prefix('.').map_or(0, |after| {
                    let digits = run(after, digit);
                    if digits > 0 { digits + 1 } else { 0 }
                });
                let text = &rest[..whole + part];
                let number = text.parse::<f64>().ok().filter(|n| n.is_finite());
                out.push(Token::Number(
                    number.ok_or_else(|| format!("“{text}” is no number"))?,
                ));
                whole + part
            }
        } else if is_word(first) {
            let word = run(rest, is_word);
            out.push(Token::Word(rest[..word].to_lowercase()));
            word
        } else {
            let sign = SIGNS
                .into_iter()
                .find(|sign| rest.starts_with(sign))
                .ok_or_else(|| format!("“{first}” has no meaning in a formula"))?;
            out.push(Token::Sign(sign));
            sign.len()
        };
        rest = rest[used..].trim_start();
    }
    Ok(out)
}

struct Reader {
    tokens: Vec<Token>,
    at: usize,
    level: usize,
}

impl Reader {
    fn next_is(&self, sign: &str) -> bool {
        matches!(self.tokens.get(self.at), Some(Token::Sign(s)) if *s == sign)
    }

    fn takes(&mut self, sign: &str) -> bool {
        let is = self.next_is(sign);
        self.at += usize::from(is);
        is
    }

    /// The first of `signs` that comes next, taken.
    fn one_of(&mut self, signs: &[(&str, Op)]) -> Option<Op> {
        let found = signs.iter().find(|(sign, _)| self.next_is(sign))?;
        self.at += 1;
        Some(found.1)
    }

    fn deeper<T>(
        &mut self,
        read: impl FnOnce(&mut Self) -> Result<T, String>,
    ) -> Result<T, String> {
        self.level += 1;
        if self.level > MAX_LEVELS {
            return Err(format!(
                "The formula has more than {MAX_LEVELS} levels of brackets"
            ));
        }
        let made = read(self)?;
        self.level -= 1;
        Ok(made)
    }

    fn whole(&mut self) -> Result<Expr, String> {
        const SIGNS: [(&str, Op); 6] = [
            ("=", Op::Same),
            ("!=", Op::Differs),
            ("<", Op::Less),
            ("<=", Op::AtMost),
            (">", Op::More),
            (">=", Op::AtLeast),
        ];
        let left = self.plus()?;
        let Some(op) = self.one_of(&SIGNS) else {
            return Ok(left);
        };
        let right = self.plus()?;
        if self.one_of(&SIGNS).is_some() {
            return Err("Compare two values at a time".to_owned());
        }
        Ok(Expr::Two(op, Box::new(left), Box::new(right)))
    }

    fn plus(&mut self) -> Result<Expr, String> {
        let mut left = self.times()?;
        while let Some(op) = self.one_of(&[("+", Op::Add), ("-", Op::Sub)]) {
            left = Expr::Two(op, Box::new(left), Box::new(self.times()?));
        }
        Ok(left)
    }

    fn times(&mut self) -> Result<Expr, String> {
        let mut left = self.signed()?;
        while let Some(op) = self.one_of(&[("*", Op::Mul), ("/", Op::Div), ("%", Op::Rest)]) {
            left = Expr::Two(op, Box::new(left), Box::new(self.signed()?));
        }
        Ok(left)
    }

    fn signed(&mut self) -> Result<Expr, String> {
        if self.takes("-") {
            let inner = self.deeper(Self::signed)?;
            return Ok(Expr::Minus(Box::new(inner)));
        }
        let base = self.single()?;
        if self.takes("^") {
            let power = self.deeper(Self::signed)?;
            return Ok(Expr::Two(Op::Pow, Box::new(base), Box::new(power)));
        }
        Ok(base)
    }

    fn single(&mut self) -> Result<Expr, String> {
        let token = self.tokens.get(self.at).cloned();
        self.at += 1;
        match token {
            Some(Token::Number(n)) => Ok(Expr::Value(Value::Number(n))),
            Some(Token::Text(text)) => Ok(Expr::Value(Value::Text(text))),
            Some(Token::Word(word)) if self.takes("(") => self.call(&word),
            Some(Token::Word(word)) if self.takes(".") => match self.tokens.get(self.at) {
                Some(Token::Word(column)) => {
                    let column = Expr::Column(word, column.clone());
                    self.at += 1;
                    Ok(column)
                }
                _ => Err(format!("After “{word}.” comes the name of a column")),
            },
            Some(Token::Word(word)) => Ok(Expr::Name(word)),
            Some(Token::Sign("(")) => {
                let inner = self.deeper(Self::whole)?;
                self.closed()?;
                Ok(inner)
            }
            Some(Token::Sign(sign)) => Err(format!("A value is missing before “{sign}”")),
            None => Err("The formula stops where a value should come".to_owned()),
        }
    }

    fn closed(&mut self) -> Result<(), String> {
        if self.takes(")") {
            Ok(())
        } else {
            Err("A closing bracket is missing in the formula".to_owned())
        }
    }

    fn call(&mut self, word: &str) -> Result<Expr, String> {
        let known = FUNCTIONS.iter().find(|(name, ..)| *name == word);
        let Some(&(name, least, most)) = known else {
            let names: Vec<&str> = FUNCTIONS.iter().map(|(name, ..)| *name).collect();
            return Err(format!(
                "“{}” is not a function; there are {}",
                super::super::parse::short(word),
                names.join(", ")
            ));
        };
        let mut args = Vec::new();
        if !self.takes(")") {
            loop {
                args.push(self.deeper(Self::whole)?);
                if !self.takes(",") {
                    break;
                }
            }
            self.closed()?;
        }
        if args.len() < least || args.len() > most {
            let wants = match (least, most) {
                (1, usize::MAX) => "one value or more".to_owned(),
                (1, 1) => "one value".to_owned(),
                (a, b) if a == b => format!("{a} values"),
                (a, b) => format!("{a} or {b} values"),
            };
            return Err(format!("{name} takes {wants}, not {}", args.len()));
        }
        let column = args.iter().any(|a| matches!(a, Expr::Column(..)));
        if column && !takes_columns(name) {
            return Err(format!(
                "{name} takes no column; use sum, average, min, max or count"
            ));
        }
        Ok(Expr::Call(name, args))
    }
}

pub(super) fn read(source: &str) -> Result<Expr, String> {
    if source.trim().is_empty() {
        return Err("The formula is empty".to_owned());
    }
    if source.chars().count() > MAX_LENGTH {
        return Err(format!("The formula is over {MAX_LENGTH} characters"));
    }
    let mut reader = Reader {
        tokens: tokens(source)?,
        at: 0,
        level: 0,
    };
    let whole = reader.whole()?;
    if reader.at < reader.tokens.len() {
        return Err(if reader.next_is(")") {
            "The formula has a closing bracket too many".to_owned()
        } else {
            "Something is missing between two values of the formula, such as + or *".to_owned()
        });
    }
    Ok(whole)
}
