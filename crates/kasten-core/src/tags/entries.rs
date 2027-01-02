//! How many of its entries a view shows: `limit` for the view on its own,
//! `page_limit` for one that stands in a page. It counts in each group or
//! column. A view without them, or with `null`, shows what the app shows
//! anyway. Only the type of the settings is checked.

use serde_json::Value;

/// Checks `limit` and `page_limit` of one view (any kind): absent, `null`, a
/// whole number from 1, or `all`. The error is a plain sentence naming the view.
pub fn check_view(view: &Value) -> Result<(), String> {
    for key in ["limit", "page_limit"] {
        let fits = match view.get(key) {
            None | Some(Value::Null) => true,
            Some(Value::String(word)) => word == "all",
            Some(Value::Number(n)) => n.as_u64().is_some_and(|n| n > 0),
            Some(_) => false,
        };
        if !fits {
            let name = view
                .get("name")
                .and_then(Value::as_str)
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .unwrap_or("view");
            return Err(format!(
                "The view “{name}” has a {key} setting that is neither a whole number from 1 nor all"
            ));
        }
    }
    Ok(())
}
