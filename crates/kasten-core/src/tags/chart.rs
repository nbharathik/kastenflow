//! The settings of a `chart` view:
//! `{name, type: chart, chart: column, group_by: <property?>, interval: <for dates>,
//! measure: count|sum|average|min|max, value: <number>, color_by: <property?>,
//! hide_empty, largest_first, numbers: true|false}`.
//!
//! A pure check over the view and a way to look up a property's type, as for a
//! timeline. Keys it does not know are kept as written; only the ones it names
//! are checked.

use serde_json::Value;

/// How the numbers are drawn; `column` when a view does not say.
pub const CHARTS: [&str; 7] = ["column", "bar", "line", "area", "pie", "ring", "number"];

/// What each group is measured by; `count` when a view does not say.
pub const MEASURES: [&str; 5] = ["count", "sum", "average", "min", "max"];

/// The stretches of time a date is gathered by; `month` when a view does not say.
pub const INTERVALS: [&str; 5] = ["day", "week", "month", "quarter", "year"];

/// What every page has besides the tag's properties.
const BUILT_IN: [&str; 5] = ["created", "updated", "project", "type", "tags"];

/// Property types that hold numbers (a formula may give one).
const NUMBER_KINDS: [&str; 2] = ["number", "formula"];

const FLAGS: [&str; 3] = ["hide_empty", "largest_first", "numbers"];

fn named<'a>(view: &'a Value, key: &str) -> Result<Option<&'a str>, String> {
    match view.get(key) {
        None | Some(Value::Null) => Ok(None),
        Some(value) => match value.as_str().map(str::trim) {
            Some(text) if !text.is_empty() => Ok(Some(text)),
            _ => Err(format!("has a {key} that is not a name")),
        },
    }
}

fn one_of<'a>(view: &'a Value, key: &str, choices: &[&str]) -> Result<Option<&'a str>, String> {
    let found = named(view, key)?;
    match found {
        Some(text) if !choices.contains(&text) => Err(format!(
            "has a {key} “{text}” that is not one of {}",
            choices.join(", ")
        )),
        _ => Ok(found),
    }
}

/// Checks one chart view. `kind_of` gives the type of the property a key
/// names, or `None` when the tag has no such property.
pub fn check_view<'a>(
    view: &Value,
    kind_of: &dyn Fn(&str) -> Option<&'a str>,
) -> Result<(), String> {
    let name = view.get("name").and_then(Value::as_str).unwrap_or("chart");
    check(view, kind_of).map_err(|why| format!("The chart “{}” {why}", name.trim()))
}

fn check<'a>(view: &Value, kind_of: &dyn Fn(&str) -> Option<&'a str>) -> Result<(), String> {
    one_of(view, "chart", &CHARTS)?;
    one_of(view, "interval", &INTERVALS)?;
    let measure = one_of(view, "measure", &MEASURES)?.unwrap_or("count");
    for (key, verb) in [("group_by", "groups"), ("color_by", "colours")] {
        if let Some(property) = named(view, key)?
            && kind_of(property).is_none()
            && !BUILT_IN.contains(&property)
        {
            return Err(format!(
                "{verb} by “{property}”, which is not a property of this tag"
            ));
        }
    }
    match named(view, "value")? {
        None if measure != "count" => {
            return Err(format!(
                "needs a value: the number property its {measure} is taken of"
            ));
        }
        None => {}
        Some(value) => match kind_of(value) {
            None => {
                return Err(format!(
                    "measures “{value}”, which is not a property of this tag"
                ));
            }
            Some(kind) if !NUMBER_KINDS.contains(&kind) => {
                return Err(format!(
                    "measures “{value}”, which is a {} property; a value must be a number",
                    kind.replace('_', " ")
                ));
            }
            Some(_) => {}
        },
    }
    for key in FLAGS {
        if view.get(key).is_some_and(|v| !v.is_boolean()) {
            return Err(format!("has a {key} that is not true or false"));
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    fn says(view: Value) -> Result<(), String> {
        check_view(&view, &|key| match key {
            "status" => Some("select"),
            "due" => Some("date"),
            "price" => Some("number"),
            _ => None,
        })
    }

    #[test]
    fn a_chart_may_say_all_or_nothing() {
        assert_eq!(says(json!({"name": "C", "type": "chart"})), Ok(()));
        assert_eq!(
            says(
                json!({"name": "C", "type": "chart", "chart": "area", "group_by": "due", "interval": "quarter",
                    "measure": "sum", "value": "price", "color_by": "status", "hide_empty": true, "mine": 3})
            ),
            Ok(())
        );
        assert_eq!(
            says(json!({"name": "C", "group_by": "created", "color_by": "project"})),
            Ok(())
        );
    }

    #[test]
    fn what_cannot_be_drawn_is_refused_in_plain_words() {
        for (view, why) in [
            (
                json!({"name": "C", "chart": "radar"}),
                "The chart “C” has a chart “radar” that is not one of column, bar",
            ),
            (
                json!({"name": "C", "group_by": "gone"}),
                "groups by “gone”, which is not a property",
            ),
            (json!({"name": "C", "measure": "sum"}), "needs a value"),
            (
                json!({"name": "C", "measure": "sum", "value": "status"}),
                "which is a select property; a value must be a number",
            ),
            (
                json!({"name": "C", "interval": "hour"}),
                "not one of day, week",
            ),
            (
                json!({"name": "C", "hide_empty": "yes"}),
                "hide_empty that is not true or false",
            ),
        ] {
            let said = says(view).unwrap_err();
            assert!(said.contains(why), "{said}");
        }
    }
}
