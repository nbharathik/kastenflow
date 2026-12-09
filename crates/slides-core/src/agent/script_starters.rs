//! Starter scripts: a shelf of small, ready scripts to copy into a deck (`deck_script` kind save with `starter`). Each
//! one uses only the builder (`deck.slide`, `deck.table`, `deck.chart`, `deck.headings`) and what its `@input` lines
//! bring in. A person or an agent edits the copy: the paths in the `@input` lines are where to point it.

/// The starters, by name.
pub(super) const NAMES: [&str; 5] = ["headings", "results-table", "chart", "agenda", "thanks"];

/// One slide for each heading of a note.
const HEADINGS: &str = "// note: one slide per heading of a note
// @input page note notes/my-note.md
for (const h of deck.headings(inputs.page)) {
  deck.slide(\"title-body\", { title: h.title, body: h.lines.slice(0, 6) });
}
return deck.done();
";

/// A results table from a CSV of the assets, ten rows to a slide.
const RESULTS_TABLE: &str = "// note: a results table from a CSV in assets/
// @input results asset assets/results.csv
const rows = kit.csv(inputs.results);
for (let i = 0; i < rows.length; i += 10) {
  const title = i === 0 ? \"Results\" : \"Results, continued\";
  deck.slide(\"title-only\", { title }).table(rows.slice(i, i + 10));
}
return deck.done();
";

/// A bar chart of the first two columns of a CSV.
const CHART: &str = "// note: a bar chart of the first two columns of a CSV
// @input data asset assets/data.csv
const rows = kit.csv(inputs.data);
if (rows.length === 0) throw new Error(\"assets/data.csv has no rows to chart\");
const [labelKey, valueKey] = Object.keys(rows[0]);
const data = { labels: rows.map((r) => String(r[labelKey])), values: rows.map((r) => Number(r[valueKey])), name: valueKey };
deck.slide(\"title-only\", { title: valueKey }).chart(data, { kind: \"bar\", title: valueKey });
return deck.done();
";

/// An agenda slide from the headings of a note.
const AGENDA: &str = "// note: an agenda from the main headings of a note
// @input page note notes/my-note.md
const names = deck.headings(inputs.page).filter((h) => h.level <= 2).map((h) => h.title);
deck.slide(\"title-body\", { title: \"Agenda\", body: names });
return deck.done();
";

/// A closing slide.
const THANKS: &str = "// note: a closing slide
deck.slide(\"title-only\", { title: \"Thank you\" });
return deck.done();
";

/// The text of the starter `name`.
pub(super) fn starter(name: &str) -> Option<&'static str> {
    Some(match name {
        "headings" => HEADINGS,
        "results-table" => RESULTS_TABLE,
        "chart" => CHART,
        "agenda" => AGENDA,
        "thanks" => THANKS,
        _ => return None,
    })
}

#[cfg(test)]
mod tests {
    use super::super::scripts::{inputs_of, note_of};
    use super::*;

    #[test]
    fn every_starter_has_a_note_and_inputs_that_read_and_ends_by_returning_the_deck() {
        for name in NAMES {
            let code = starter(name).unwrap_or_else(|| panic!("no starter {name}"));
            assert!(note_of(code).is_some(), "{name} has no note");
            assert!(inputs_of(code).is_ok(), "{name}");
            assert!(code.contains("return deck.done();"), "{name}");
        }
        assert!(starter("nothing").is_none());
    }
}
