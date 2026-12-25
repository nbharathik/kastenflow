use super::*;
use crate::model::{Base, TableRow, empty_cell};

fn table(rows: &[&[&str]]) -> TableEl {
    let columns = rows.iter().map(|r| r.len()).max().unwrap_or(1);
    TableEl {
        base: Base::new("t").place(0.0, 0.0, 600.0, 200.0),
        columns: vec![1.0; columns],
        rows: rows
            .iter()
            .map(|row| TableRow {
                height: None,
                cells: row
                    .iter()
                    .map(|words| TableCell {
                        text: Text::plain(*words),
                        ..empty_cell()
                    })
                    .collect(),
                extra: Default::default(),
            })
            .collect(),
        header_row: true,
        table_style: None,
        extra: Default::default(),
    }
}

#[test]
fn rows_with_room_for_their_words_share_the_box_evenly() {
    let theme = crate::themes::light();
    let t = table(&[&["Name", "Age"], &["Ada", "36"]]);
    assert_eq!(rows(&theme, &t, 600.0, 200.0), [100.0, 100.0]);
}

#[test]
fn a_row_that_needs_more_takes_it_from_the_others_and_then_from_past_the_box() {
    let theme = crate::themes::light();
    let long =
        "Words that go on for a good while and take several lines in a narrow column of a table";
    let t = table(&[&["Name", "What"], &["Ada", long]]);
    let fitted = rows(&theme, &t, 600.0, 180.0);
    assert!(fitted[1] > 90.0 && fitted[0] < 90.0, "{fitted:?}");
    assert!((fitted.iter().sum::<f64>() - 180.0).abs() < 0.01);
    let past = rows(&theme, &t, 600.0, 60.0);
    assert!(past.iter().sum::<f64>() > 60.0, "{past:?}");
}

#[test]
fn columns_are_as_wide_as_their_words_ask() {
    let theme = crate::themes::light();
    let t = table(&[&["Planet", "What it is made of, mostly"], &["Mars", "Rock"]]);
    let widths = columns_for(&theme, &t, 600.0);
    assert!(widths[1] > widths[0], "{widths:?}");
    assert!((widths.iter().sum::<f64>() - 600.0).abs() < 0.01);
}

#[test]
fn a_column_of_figures_is_known_by_what_is_under_its_header() {
    let t = table(&[
        &["Planet", "Moons", "Day", "Note"],
        &["Mars", "2", "24.6 h", "red"],
        &["Venus", "0", "-", "4 billion years old"],
    ]);
    assert_eq!(figure_columns(&t), [false, true, true, false]);
}
