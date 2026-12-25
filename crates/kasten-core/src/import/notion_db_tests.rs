use super::*;

fn cells(rows: &[&[&str]]) -> Vec<Vec<String>> {
    rows.iter()
        .map(|r| r.iter().map(|c| c.to_string()).collect())
        .collect()
}

#[test]
fn names_properties_as_keys() {
    assert_eq!(prop_key("Due date"), "due_date");
    assert_eq!(prop_key(" Last edited time "), "last_edited_time");
    assert_eq!(prop_key("Größe (cm)"), "größe_cm");
    assert_eq!(prop_key("???"), "property");
}

#[test]
fn reads_column_types_from_values() {
    let headers: Vec<String> = [
        "Name", "Done", "Rating", "When", "Link", "Priority", "Tags", "Who", "Stage",
    ]
    .iter()
    .map(|s| s.to_string())
    .collect();
    let rows = cells(&[
        &[
            "A",
            "Yes",
            "4.5",
            "May 1, 2026",
            "https://a.example",
            "1",
            "x, y",
            "Ann",
            "Idea",
        ],
        &["B", "No", "3", "", "", "2", "y", "Bob", "Idea"],
    ]);
    let found = columns(&headers, &rows, &[]);
    let kinds: Vec<(&str, &str)> = found.iter().map(|c| (c.key.as_str(), c.kind)).collect();
    assert_eq!(
        kinds,
        [
            ("done", "checkbox"),
            ("rating", "number"),
            ("when", "date"),
            ("link", "url"),
            ("priority", "select"),
            ("tags", "multi_select"),
            ("who", "text"),
            ("stage", "select"),
        ]
    );
    let values = props(&columns(&headers, &rows, &[]), &rows[0], &[], |_, _| None).props;
    assert_eq!(
        Value::Object(values),
        json!({"done": true, "rating": 4.5, "when": "2026-05-01", "link": "https://a.example", "priority": "1", "tags": ["x", "y"], "who": "Ann", "stage": "Idea"})
    );
}

#[test]
fn keeps_both_ends_of_a_range_and_their_hours() {
    let headers = vec!["Name".to_owned(), "When".to_owned(), "when".to_owned()];
    let rows = cells(&[
        &["A", "May 1, 2026 9:00 AM → May 3, 2026", "x"],
        &["B", "May 9, 2026", ""],
    ]);
    let columns = columns(&headers, &rows, &[]);
    let row = props(&columns, &rows[0], &[], |_, _| None);
    assert_eq!(
        Value::Object(row.props),
        json!({"when": "2026-05-01T09:00", "when_end": "2026-05-03", "when_2": "x"})
    );
}

/// One column of `values` under `name`, and what each row has for it.
fn column(name: &str, values: &[&str]) -> (Column, Vec<Value>) {
    let headers = ["Name".to_owned(), name.to_owned()];
    let rows: Vec<Vec<String>> = values
        .iter()
        .map(|v| vec!["A".to_owned(), (*v).to_owned()])
        .collect();
    let found = columns(&headers, &rows, &[]).remove(0);
    let values = rows
        .iter()
        .map(|row| {
            let mut props = props(std::slice::from_ref(&found), row, &[], |_, _| None).props;
            props.remove(&found.key).unwrap_or_default()
        })
        .collect();
    (found, values)
}

#[test]
fn a_column_of_several_kinds_is_text_as_it_is_written() {
    for values in [
        ["$5.00", "€7.00", "3"],
        ["12", "1,5", "7"],
        ["May 1, 2026", "soon", "May 2, 2026"],
        ["03/04/2026", "05/06/2026", "07/08/2026"],
        ["https://a.example", "a.example", "b"],
        ["a@b.example", "ask Ann", ""],
        ["x,y", "x, y", "y,  x"],
        ["one\ntwo", " kept ", "one"],
    ] {
        let (found, read) = column("Mixed", &values);
        assert_eq!(found.kind, "text", "{values:?}");
        for (value, read) in values.iter().zip(read) {
            assert_eq!(read.as_str().unwrap_or(""), *value);
        }
    }
}

#[test]
fn keeps_what_a_number_counts() {
    let (found, read) = column("Budget", &["$1,200.50", "", "$3.00"]);
    assert_eq!((found.kind, found.key.as_str()), ("number", "budget_usd"));
    assert_eq!(read, [json!(1200.5), json!(null), json!(3)]);
    let key = |name: &str, values: &[&str]| column(name, values).0.key;
    assert_eq!(key("Price (EUR)", &["€1.00"]), "price_eur");
    assert_eq!(key("Progress", &["45%", "100%"]), "progress_percent");
}

#[test]
fn tells_kinds_that_look_alike_apart() {
    let kind = |name: &str, values: &[&str]| column(name, values).0.kind;
    assert_eq!(kind("Done", &["Yes", "No"]), "checkbox");
    // A checkbox is never empty.
    assert_eq!(kind("Coming", &["Yes", "", "No", "Yes", "No"]), "select");
    assert_eq!(kind("Phone", &["5551234567", "5551234568"]), "text");
    let (mail, read) = column("Mail", &["a@b.example", ""]);
    assert_eq!((mail.kind, &read[0]), ("url", &json!("mailto:a@b.example")));
    assert_eq!(
        kind("Assignee", &["Ann Lee, Bo Ray", "Bo Ray"]),
        "multi_select"
    );
    // Names of the app's own fields are left to them.
    assert_eq!(column("Created", &["May 1, 2026"]).0.key, "created_2");
}
