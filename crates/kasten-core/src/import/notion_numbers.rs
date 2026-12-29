//! Numbers as Notion writes them in an export: plain, with commas between
//! the thousands, or with a currency or `%`. The unit is told apart, so that
//! it can stand in the property's name; a number that would not come out as
//! exactly the same amount is none.

use serde_json::Value;

use super::outline_text::typed;

/// The currencies Notion offers by their marks, the longer marks first.
const MARKS: [(&str, &str); 24] = [
    ("CA$", "cad"),
    ("CN¥", "cny"),
    ("HK$", "hkd"),
    ("NZ$", "nzd"),
    ("MX$", "mxn"),
    ("NT$", "twd"),
    ("AU$", "aud"),
    ("US$", "usd"),
    ("R$", "brl"),
    ("A$", "aud"),
    ("zł", "pln"),
    ("$", "usd"),
    ("€", "eur"),
    ("£", "gbp"),
    ("¥", "jpy"),
    ("₽", "rub"),
    ("₹", "inr"),
    ("₩", "krw"),
    ("₺", "try"),
    ("₪", "ils"),
    ("₱", "php"),
    ("₫", "vnd"),
    ("₴", "uah"),
    ("%", "percent"),
];

/// And by their codes.
const CODES: [&str; 40] = [
    "aed", "ars", "aud", "brl", "cad", "chf", "clp", "cny", "cop", "czk", "dkk", "egp", "eur",
    "gbp", "hkd", "huf", "idr", "ils", "inr", "jpy", "krw", "kzt", "mxn", "myr", "nok", "nzd",
    "pen", "php", "pln", "ron", "rub", "sar", "sek", "sgd", "thb", "try", "twd", "usd", "uyu",
    "zar",
];

/// A number, and what it counts.
#[derive(Debug, Clone, PartialEq)]
pub(crate) struct Amount {
    pub value: Value,
    pub unit: Option<&'static str>,
}

/// The unit in front of or after a number, and the text without it.
fn unit(text: &str) -> (Option<&'static str>, &str) {
    for (mark, name) in MARKS {
        let rest = match text.strip_suffix(mark) {
            None if name != "percent" => text.strip_prefix(mark),
            rest => rest,
        };
        if let Some(rest) = rest {
            return (Some(name), rest.trim());
        }
    }
    for code in CODES {
        let is = |part: Option<&str>| part.is_some_and(|p| p == code.to_uppercase());
        if is(text.get(..3)) {
            return (Some(code), text[3..].trim());
        }
        if text.len() > 3 && is(text.get(text.len() - 3..)) {
            return (Some(code), text[..text.len() - 3].trim());
        }
    }
    (None, text)
}

/// `1,234.50` as a number; none unless its commas part thousands and all its
/// digits can be kept.
fn grouped(text: &str) -> Option<Value> {
    let (whole, part) = match text.split_once('.') {
        Some((whole, part)) => (whole, Some(part)),
        None => (text, None),
    };
    let digits = |s: &str| !s.is_empty() && s.bytes().all(|b| b.is_ascii_digit());
    let mut groups = whole.split(',');
    let first = groups.next()?;
    let rest: Vec<&str> = groups.collect();
    let fits = digits(first)
        && part.is_none_or(digits)
        && (rest.is_empty() || first.len() <= 3)
        && rest.iter().all(|g| g.len() == 3 && digits(g))
        && (first == "0" && rest.is_empty() || !first.starts_with('0'));
    let whole = whole.replace(',', "");
    if !fits || whole.len() + part.map_or(0, str::len) > 15 {
        return None;
    }
    let part = part.unwrap_or("").trim_end_matches('0');
    if part.is_empty() {
        return whole.parse::<i64>().ok().map(Value::from);
    }
    let number: f64 = format!("{whole}.{part}").parse().ok()?;
    serde_json::Number::from_f64(number).map(Value::Number)
}

/// A whole value as an amount. Without a unit or commas only one that is
/// written here just as it is there: `0301234567`, `+49151` and `1.50` are none.
pub(crate) fn amount(text: &str) -> Option<Amount> {
    let text = text.replace(['\u{a0}', '\u{202f}'], " ").replace('−', "-");
    let text = text.trim();
    let exact = typed(text);
    if exact.is_number() {
        return Some(Amount {
            value: exact,
            unit: None,
        });
    }
    let (minus, rest) = match text.strip_prefix('-') {
        Some(rest) => (true, rest.trim()),
        None => (false, text),
    };
    let (unit, rest) = unit(rest);
    if unit.is_none() && !rest.contains(',') {
        return None;
    }
    let (minus, rest) = match rest.strip_prefix('-') {
        Some(_) if minus => return None,
        Some(rest) => (true, rest),
        None => (minus, rest),
    };
    let value = grouped(rest)?;
    let value = match (minus, value.as_i64(), value.as_f64()) {
        (false, ..) => value,
        (true, Some(whole), _) => Value::from(-whole),
        (true, None, Some(number)) => Value::from(-number),
        _ => return None,
    };
    Some(Amount { value, unit })
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn keeps_the_amount_and_its_unit() {
        let read = |text: &str| amount(text).map(|a| (a.value, a.unit));
        for (text, value, unit) in [
            ("4.5", json!(4.5), None),
            ("-3", json!(-3), None),
            ("1,234,567", json!(1_234_567), None),
            ("$1,200.50", json!(1200.5), Some("usd")),
            ("-$5.00", json!(-5), Some("usd")),
            ("CA$7", json!(7), Some("cad")),
            ("€0.05", json!(0.05), Some("eur")),
            ("12.00 €", json!(12), Some("eur")),
            ("CHF\u{a0}1,000.00", json!(1000), Some("chf")),
            ("45.5%", json!(45.5), Some("percent")),
        ] {
            assert_eq!(read(text), Some((value, unit)), "{text}");
        }
        for text in [
            "0301234567",
            "+4915112345",
            "1.50",
            "1,5",
            "12,34,567",
            "$01",
            "$",
            "5 km",
            "12345678901234567.25%",
            "$1-2",
            "",
        ] {
            assert_eq!(read(text), None, "{text}");
        }
    }
}
