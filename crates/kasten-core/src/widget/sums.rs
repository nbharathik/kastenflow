//! The sums of a widget (docs/widgets.md, "Sums"): reading a formula and
//! working it out. Nothing here can write, reach a network or run for long: a
//! formula has at most 1000 characters and 32 levels, and no loops. A result is
//! never infinite or "not a number"; those are problems, said in words.

mod read;
mod work;

use std::collections::BTreeSet;

use read::Expr;

use crate::tags::formula::Day;

/// The longest formula, in characters.
pub const MAX_LENGTH: usize = 1000;
/// The most brackets, functions, signs and powers inside one another.
pub const MAX_LEVELS: usize = 32;

/// What stands behind a name, or comes out of a sum.
#[derive(Debug, Clone, PartialEq)]
pub enum Value {
    Number(f64),
    Text(String),
    Yes(bool),
    /// Nothing is there yet.
    Empty,
}

/// What a sum can ask for.
pub struct Env<'a> {
    /// The value of a name, or None when nothing has that name.
    pub get: &'a dyn Fn(&str) -> Option<Value>,
    /// The cells of a table's column.
    pub column: &'a dyn Fn(&str, &str) -> Option<Vec<Value>>,
    pub today: Day,
}

/// A formula that could be read.
#[derive(Debug, Clone, PartialEq)]
pub struct Formula(Expr);

impl Formula {
    pub fn parse(source: &str) -> Result<Formula, String> {
        read::read(source).map(Formula)
    }

    /// The value, or a sentence that says why there is none.
    pub fn work_out(&self, env: &Env) -> Result<Value, String> {
        work::work(&self.0, env)
            .and_then(|value| match value {
                Value::Empty => Err(work::Trouble::Missing("There is nothing yet".to_owned())),
                // There is no "minus nothing".
                Value::Number(0.0) => Ok(Value::Number(0.0)),
                value => Ok(value),
            })
            .map_err(work::Trouble::words)
    }

    /// The names it uses, and the columns as `(table, column)`.
    pub fn uses(&self) -> (BTreeSet<String>, BTreeSet<(String, String)>) {
        let (mut names, mut columns) = (BTreeSet::new(), BTreeSet::new());
        let mut next = vec![&self.0];
        while let Some(expr) = next.pop() {
            match expr {
                Expr::Name(name) => {
                    names.insert(name.clone());
                }
                Expr::Column(table, column) => {
                    columns.insert((table.clone(), column.clone()));
                }
                Expr::Minus(inner) => next.push(inner),
                Expr::Two(_, a, b) => next.extend([&**a, &**b]),
                Expr::Call(_, args) => next.extend(args),
                Expr::Value(_) => {}
            }
        }
        (names, columns)
    }
}

/// Reads a formula and works it out.
pub fn evaluate(formula: &str, env: &Env) -> Result<Value, String> {
    Formula::parse(formula)?.work_out(env)
}

/// The name sums call a title by: small letters, and one `_` for each run of
/// what is no letter or digit, none at the ends.
pub fn slug(title: &str) -> String {
    let title = title.to_lowercase();
    title
        .split(|c: char| !c.is_alphanumeric())
        .filter(|word| !word.is_empty())
        .collect::<Vec<_>>()
        .join("_")
}

/// The two halves of `Score = cost * 3`: the column's title and the formula.
pub fn calc_of(line: &str) -> Option<(&str, &str)> {
    let (title, formula) = line.split_once('=')?;
    let (title, formula) = (title.trim(), formula.trim());
    (!title.is_empty() && !formula.is_empty()).then_some((title, formula))
}
