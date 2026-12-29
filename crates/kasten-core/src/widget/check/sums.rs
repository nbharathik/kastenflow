//! Formulas: whether each can be read, and whether what it names is there.

use std::collections::{BTreeMap, BTreeSet};

use super::super::parse::Part;
use super::super::parts::{info, nearest};
use super::super::sums::{Formula, calc_of, slug};
use super::needs::cells;
use super::{Found, short};

/// The name sums call a part by, when they can.
fn name_of(part: &Part) -> Option<String> {
    let name = slug(part.one("name").unwrap_or(&part.title));
    (info(&part.kind)?.has_name() && !name.is_empty()).then_some(name)
}

/// The columns of a table, or None when they come from the page or the vault
/// and are not known here.
fn columns_of(table: &Part) -> Option<BTreeSet<String>> {
    let own = cells(table.one("columns")?);
    let calcs = table.all("calc").filter_map(|c| calc_of(&c.value));
    Some(
        own.iter()
            .map(String::as_str)
            .chain(calcs.map(|(title, _)| title))
            .map(slug)
            .collect(),
    )
}

type Names<'a> = BTreeMap<String, &'a Part>;

fn missing<'a>(name: &str, there: impl Iterator<Item = &'a str> + Clone) -> String {
    let tail = match nearest(name, there.clone()) {
        Some(near) => format!("Did you mean “{near}”?"),
        None => {
            let all: Vec<&str> = there.take(12).collect();
            if all.is_empty() {
                "No part here has a name yet".to_owned()
            } else {
                format!("There are: {}", all.join(", "))
            }
        }
    };
    format!(
        "The formula names “{}”, which is not there. {tail}",
        short(name)
    )
}

/// Reads a formula, and looks for the parts and columns it names. `own` are
/// the columns of the table it stands in.
fn formula(text: &str, line: usize, names: &Names, own: &BTreeSet<String>, found: &mut Found) {
    let read = match Formula::parse(text) {
        Ok(read) => read,
        Err(why) => return found.add(line, why),
    };
    let (used, columns) = read.uses();
    for name in used {
        if !names.contains_key(&name) && !own.contains(&name) {
            let there = names.keys().chain(own).map(String::as_str);
            found.add(line, missing(&name, there));
        } else if names.get(&name).is_some_and(|p| p.kind == "table") && !own.contains(&name) {
            let text =
                format!("“{name}” is a table; name a column of it, such as sum({name}.price)");
            found.add(line, text);
        }
    }
    for (table, column) in columns {
        let Some(part) = names.get(&table) else {
            let tables = names.iter().filter(|(_, p)| p.kind == "table");
            found.add(line, missing(&table, tables.map(|(name, _)| name.as_str())));
            continue;
        };
        if part.kind != "table" {
            found.add(line, format!("“{table}” is no table, so it has no columns"));
        } else if let Some(there) = columns_of(part)
            && !there.contains(&column)
        {
            let there = there.iter().map(String::as_str);
            found.add(line, missing(&format!("{table}.{column}"), there));
        }
    }
}

/// What each sum needs first: the names in its formula, a table's calcs too.
fn uses(part: &Part) -> BTreeSet<String> {
    let calcs = part.all("calc").filter_map(|c| calc_of(&c.value));
    let own = columns_of(part).unwrap_or_default();
    let mut all = BTreeSet::new();
    let formulas = calcs.map(|(_, formula)| formula).chain(part.one("formula"));
    for read in formulas.filter_map(|text| Formula::parse(text).ok()) {
        let (names, columns) = read.uses();
        all.extend(names.into_iter().filter(|name| !own.contains(name)));
        all.extend(columns.into_iter().map(|(table, _)| table));
    }
    all
}

/// Sums that need themselves, on whatever way round.
fn circles(names: &Names, found: &mut Found) {
    let needs: BTreeMap<&str, BTreeSet<String>> = names
        .iter()
        .map(|(name, part)| (name.as_str(), uses(part)))
        .collect();
    for (name, part) in names {
        let mut seen = BTreeSet::new();
        let mut next: Vec<&String> = needs[name.as_str()].iter().collect();
        while let Some(one) = next.pop() {
            if one == name {
                let line = part.all("formula").next().map_or(part.line, |f| f.line);
                found.add(line, format!("“{name}” is worked out from itself"));
                break;
            }
            if seen.insert(one) {
                next.extend(needs.get(one.as_str()).into_iter().flatten());
            }
        }
    }
}

pub(super) fn sums(all: &[&Part], found: &mut Found) {
    let mut names = Names::new();
    for part in all {
        if let Some(name) = name_of(part) {
            // The first of two equal names is the one that counts.
            names.entry(name).or_insert(part);
        }
    }
    for part in all {
        if let Some(setting) = part.all("formula").next().filter(|_| part.kind == "sum")
            && !setting.value.is_empty()
        {
            formula(
                &setting.value,
                setting.line,
                &names,
                &BTreeSet::new(),
                found,
            );
        }
        if part.kind != "table" {
            continue;
        }
        let Some(columns) = columns_of(part) else {
            // The columns are not known here: only the formula itself is read.
            for calc in part.all("calc") {
                if let Some(Err(why)) = calc_of(&calc.value).map(|(_, f)| Formula::parse(f)) {
                    found.add(calc.line, why);
                }
            }
            continue;
        };
        for calc in part.all("calc") {
            if let Some((title, text)) = calc_of(&calc.value) {
                let mut others = columns.clone();
                others.remove(&slug(title));
                formula(text, calc.line, &names, &others, found);
            }
        }
    }
    circles(&names, found);
}
