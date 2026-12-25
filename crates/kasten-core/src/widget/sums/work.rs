//! Working a formula out.

use super::read::{Expr, Op};
use super::{Env, Value};
use crate::tags::formula::Day;

/// Why there is no value.
#[derive(Debug, Clone, PartialEq)]
pub(super) enum Trouble {
    /// Something is not filled in yet: `if_empty` has an answer to that.
    Missing(String),
    /// A mistake.
    Wrong(String),
}

impl Trouble {
    pub(super) fn words(self) -> String {
        match self {
            Trouble::Missing(why) | Trouble::Wrong(why) => why,
        }
    }
}

type Worked<T> = Result<T, Trouble>;

fn wrong<T>(why: impl Into<String>) -> Worked<T> {
    Err(Trouble::Wrong(why.into()))
}

fn finite(n: f64) -> Worked<f64> {
    if n.is_finite() {
        Ok(n)
    } else {
        wrong("The result is no number that can be shown")
    }
}

fn shown(value: &Value) -> String {
    match value {
        Value::Number(n) => n.to_string(),
        Value::Text(text) => format!("“{}”", super::super::parse::short(text)),
        Value::Yes(true) => "yes".to_owned(),
        Value::Yes(false) => "no".to_owned(),
        Value::Empty => "nothing".to_owned(),
    }
}

fn number_of(value: &Value) -> Worked<f64> {
    match value {
        Value::Number(n) => finite(*n),
        other => wrong(format!("{} is no number", shown(other))),
    }
}

fn number(expr: &Expr, env: &Env) -> Worked<f64> {
    number_of(&work(expr, env)?)
}

fn day(expr: &Expr, env: &Env) -> Worked<Day> {
    let value = work(expr, env)?;
    let found = match &value {
        Value::Text(text) => Day::parse(text),
        _ => None,
    };
    match found {
        Some(day) => Ok(day),
        None => wrong(format!("{} is no day such as 2026-12-31", shown(&value))),
    }
}

/// Equal but for the last digits, which adding tenths leaves uneven.
fn equal(a: f64, b: f64) -> bool {
    a == b || (a - b).abs() <= 1e-12 * a.abs().max(b.abs())
}

fn same(a: &Value, b: &Value) -> bool {
    match (a, b) {
        (Value::Number(a), Value::Number(b)) => equal(*a, *b),
        (Value::Text(a), Value::Text(b)) => a.trim().to_lowercase() == b.trim().to_lowercase(),
        (Value::Yes(a), Value::Yes(b)) => a == b,
        _ => false,
    }
}

/// Whether `a` comes before `b`: two numbers, or two days.
fn before(a: &Value, b: &Value) -> Worked<bool> {
    if let (Value::Number(a), Value::Number(b)) = (a, b) {
        return Ok(a < b && !equal(*a, *b));
    }
    if let (Value::Text(x), Value::Text(y)) = (a, b)
        && let (Some(x), Some(y)) = (Day::parse(x), Day::parse(y))
    {
        return Ok(x < y);
    }
    wrong(format!(
        "{} and {} have no order; compare two numbers or two days",
        shown(a),
        shown(b)
    ))
}

fn two(op: Op, a: &Expr, b: &Expr, env: &Env) -> Worked<Value> {
    let (a, b) = (work(a, env)?, work(b, env)?);
    let yes = match op {
        Op::Same => Some(same(&a, &b)),
        Op::Differs => Some(!same(&a, &b)),
        Op::Less => Some(before(&a, &b)?),
        Op::AtLeast => Some(!before(&a, &b)?),
        Op::More => Some(before(&b, &a)?),
        Op::AtMost => Some(!before(&b, &a)?),
        _ => None,
    };
    if let Some(yes) = yes {
        return Ok(Value::Yes(yes));
    }
    let (a, b) = (number_of(&a)?, number_of(&b)?);
    if b == 0.0 && matches!(op, Op::Div | Op::Rest) {
        return wrong("Nothing can be divided by 0");
    }
    finite(match op {
        Op::Add => a + b,
        Op::Sub => a - b,
        Op::Mul => a * b,
        Op::Div => a / b,
        Op::Rest => a % b,
        _ => a.powf(b),
    })
    .map(Value::Number)
}

/// Away from zero at a half, after 15 digits, so that 1.005 is a half too.
fn round(n: f64, places: f64) -> Worked<f64> {
    if !(0.0..=10.0).contains(&places) || places.fract() != 0.0 {
        return wrong("round takes 0 to 10 digits after the point");
    }
    let by = 10_f64.powi(places as i32);
    let up = finite(n.abs() * by)?;
    let up = format!("{up:.14e}").parse().unwrap_or(up);
    Ok((up + 0.5).floor() / by * n.signum())
}

fn payment(amount: f64, rate: f64, times: f64) -> Worked<f64> {
    if times <= 0.0 {
        return wrong("payment needs one time or more");
    }
    if rate == 0.0 {
        return finite(amount / times);
    }
    finite(amount * rate / (1.0 - (1.0 + rate).powf(-times)))
}

/// The values a function over many is given: a column leaves its empty cells
/// out; a value that is not there yet is missing, but for `count`.
fn many(name: &str, args: &[Expr], env: &Env) -> Worked<Vec<Value>> {
    let mut all = Vec::new();
    for arg in args {
        if let Expr::Column(table, column) = arg {
            let Some(cells) = (env.column)(table, column) else {
                return wrong(format!("There is no column “{table}.{column}”"));
            };
            let text = |v: &Value| matches!(v, Value::Text(t) if t.trim().is_empty());
            all.extend(cells.into_iter().filter(|v| *v != Value::Empty && !text(v)));
            continue;
        }
        match work(arg, env) {
            Err(Trouble::Missing(_)) if name == "count" => {}
            value => all.push(value?),
        }
    }
    Ok(all)
}

fn over_many(name: &str, args: &[Expr], env: &Env) -> Worked<f64> {
    let values = many(name, args, env)?;
    if name == "count" {
        return Ok(values.len() as f64);
    }
    let numbers = values.iter().map(number_of).collect::<Worked<Vec<_>>>()?;
    let total = finite(numbers.iter().sum())?;
    if name == "sum" {
        return Ok(total);
    }
    let least = numbers.iter().copied().reduce(f64::min);
    let most = numbers.iter().copied().reduce(f64::max);
    match (name, least, most) {
        ("min", Some(least), _) => Ok(least),
        ("max", _, Some(most)) => Ok(most),
        (_, Some(_), _) => Ok(total / numbers.len() as f64),
        _ => Err(Trouble::Missing(format!("{name} has no numbers yet"))),
    }
}

fn call(name: &str, args: &[Expr], env: &Env) -> Worked<Value> {
    // The reader has counted the values, so `args[0]` and on are there.
    let made = match (name, args) {
        ("if", [test, yes, no]) => {
            return match work(test, env)? {
                Value::Yes(true) => work(yes, env),
                Value::Yes(false) => work(no, env),
                other => wrong(format!(
                    "if needs a yes or no first, such as a > 5; {} is neither",
                    shown(&other)
                )),
            };
        }
        ("if_empty", [value, other]) => {
            return match work(value, env) {
                Err(Trouble::Missing(_)) => work(other, env),
                Ok(Value::Text(text)) if text.trim().is_empty() => work(other, env),
                value => value,
            };
        }
        ("round", [n]) => round(number(n, env)?, 0.0)?,
        ("round", [n, places]) => round(number(n, env)?, number(places, env)?)?,
        ("floor", [n]) => number(n, env)?.floor(),
        ("ceil", [n]) => number(n, env)?.ceil(),
        ("abs", [n]) => number(n, env)?.abs(),
        ("sqrt", [n]) => {
            let n = number(n, env)?;
            if n < 0.0 {
                return wrong("A number below 0 has no square root");
            }
            n.sqrt()
        }
        ("days_until", [to]) => (day(to, env)?.0 - env.today.0) as f64,
        ("days_since", [from]) => (env.today.0 - day(from, env)?.0) as f64,
        ("payment", [amount, rate, times]) => payment(
            number(amount, env)?,
            number(rate, env)?,
            number(times, env)?,
        )?,
        _ => over_many(name, args, env)?,
    };
    finite(made).map(Value::Number)
}

/// The value of a part of the formula. It is never `Empty`: that is
/// `Trouble::Missing`, with the name of what is not filled in.
pub(super) fn work(expr: &Expr, env: &Env) -> Worked<Value> {
    match expr {
        Expr::Value(value) => Ok(value.clone()),
        Expr::Name(name) => match (env.get)(name) {
            Some(Value::Empty) => Err(Trouble::Missing(format!("“{name}” is empty"))),
            Some(value) => Ok(value),
            None => wrong(format!("Nothing here is called “{name}”")),
        },
        Expr::Column(table, column) => wrong(format!(
            "“{table}.{column}” is a whole column; use it in sum, average, min, max or count"
        )),
        Expr::Minus(inner) => number(inner, env).map(|n| Value::Number(-n)),
        Expr::Two(op, a, b) => two(*op, a, b, env),
        Expr::Call(name, args) => call(name, args, env),
    }
}
