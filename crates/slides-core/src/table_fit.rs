//! How a table shares out its box: the width of its columns, the height of its rows, and which
//! columns hold figures.
//!
//! A row is as tall as its share of the box, or as tall as its words need: a row that needs more takes
//! it from the rows with room to spare, and when there is none the table reaches past its box, as
//! PowerPoint lets it, because a table that cuts its words says something wrong. The editor, the
//! export and lint all ask here, so they agree on where a row is.

use crate::lint::estimate::text_size;
use crate::model::{Element, Matrix, Paragraph, TableCell, TableEl, Text, Theme};
use crate::text_fit::ESTIMATE_SLACK;

/// Room, in units, a row may lack before it is made taller: the estimate of its words is generous.
const TOLERANCE: f64 = 2.0;

/// The sizes scaled to add up to `total`; equal shares when they have no size to go by.
fn scaled(sizes: &[f64], total: f64) -> Vec<f64> {
    let known: f64 = sizes.iter().sum();
    if known > 0.0 {
        sizes.iter().map(|s| s * total / known).collect()
    } else {
        vec![total / sizes.len().max(1) as f64; sizes.len()]
    }
}

/// The widths the columns are drawn at in a box `w` wide.
pub fn columns(table: &TableEl, w: f64) -> Vec<f64> {
    let widths: Vec<f64> = (0..table.column_count())
        .map(|i| table.columns.get(i).copied().unwrap_or(0.0).max(0.0))
        .collect();
    scaled(&widths, w)
}

/// What each row takes of a box `h` tall when its words are left out of account.
fn shares(table: &TableEl, h: f64) -> Vec<f64> {
    let given: Vec<Option<f64>> = table
        .rows
        .iter()
        .map(|r| r.height.filter(|h| *h > 0.0))
        .collect();
    let unset = given.iter().filter(|g| g.is_none()).count();
    let left = h - given.iter().flatten().sum::<f64>();
    let share = if unset > 0 {
        (left / unset as f64).max(0.0)
    } else {
        0.0
    };
    scaled(
        &given.iter().map(|g| g.unwrap_or(share)).collect::<Vec<_>>(),
        h,
    )
}

/// The words of a cell as the table sets them: the header's are bold.
fn words(cell: &TableCell, header: bool) -> Text {
    let mut text = cell.text.clone();
    if header {
        for run in text.paragraphs.iter_mut().flat_map(|p| &mut p.runs) {
            run.bold = true;
        }
    }
    text
}

/// The height each row needs for its words, cells that reach over several rows left out.
fn needs(theme: &Theme, matrix: &Matrix, header_row: bool, columns: &[f64]) -> Vec<f64> {
    let base = theme.cell_style();
    let mut need = vec![0.0_f64; matrix.rows.len()];
    for placed in matrix.cells.iter().filter(|p| p.down == 1) {
        let text = words(&placed.cell, header_row && placed.at.row == 0);
        if text.plain_text().trim().is_empty() {
            continue;
        }
        let across = placed.at.col..(placed.at.col + placed.across).min(columns.len());
        let width: f64 = columns[across].iter().sum();
        let tall = text_size(theme, base, &text, width).height / ESTIMATE_SLACK;
        need[placed.at.row] = need[placed.at.row].max(tall);
    }
    need
}

/// The heights the rows are drawn at in a box of `w` by `h`: they add up to `h`, or to more when the
/// words need more than the box has.
pub fn rows(theme: &Theme, table: &TableEl, w: f64, h: f64) -> Vec<f64> {
    let shares = shares(table, h);
    let Ok(matrix) = table.to_matrix() else {
        return shares;
    };
    let need = needs(theme, &matrix, table.header_row, &columns(table, w));
    share_out(&shares, &need, line(theme))
}

/// The heights the rows are drawn at when the words need more than a box `h` tall has; none when they fit.
pub fn past_the_box(theme: &Theme, table: &TableEl, w: f64, h: f64) -> Option<Vec<f64>> {
    let rows = rows(theme, table, w, h);
    (rows.iter().sum::<f64>() > h + TOLERANCE).then_some(rows)
}

/// The height of a cell with one line of words.
fn line(theme: &Theme) -> f64 {
    text_size(theme, theme.cell_style(), &Text::plain("0"), f64::MAX).height / ESTIMATE_SLACK
}

/// Gives the rows that need more than their share what they need, taken from the rows that can spare it.
/// A row without words keeps the height of a `line`, or what it has when that is less, so it is still
/// there to be written in.
fn share_out(shares: &[f64], need: &[f64], line: f64) -> Vec<f64> {
    let short: f64 = shares
        .iter()
        .zip(need)
        .map(|(have, need)| lacks(*have, *need))
        .sum();
    if short <= 0.0 {
        return shares.to_vec();
    }
    let spare: Vec<f64> = shares
        .iter()
        .zip(need)
        .map(|(have, need)| (have - need.max(line)).max(0.0))
        .collect();
    let taken = (short / spare.iter().sum::<f64>().max(1e-6)).min(1.0);
    shares
        .iter()
        .zip(need)
        .zip(&spare)
        .map(|((have, need), spare)| have + lacks(*have, *need) - spare * taken)
        .collect()
}

/// How much a row of `have` units is short of `need`, when it is worth making it taller.
fn lacks(have: f64, need: f64) -> f64 {
    if need > have + TOLERANCE {
        need - have
    } else {
        0.0
    }
}

/// The widths that suit the words of a table in `w` units: every column is wide enough for its longest
/// word, and what is left goes to the columns with the longest lines. In hundredths, which a file reads
/// back exactly as they were written.
pub fn columns_for(theme: &Theme, table: &TableEl, w: f64) -> Vec<f64> {
    let suited = suited(theme, table, w);
    suited.iter().map(|c| (c * 100.0).round() / 100.0).collect()
}

fn suited(theme: &Theme, table: &TableEl, w: f64) -> Vec<f64> {
    let Ok(matrix) = table.to_matrix() else {
        return columns(table, w);
    };
    let base = theme.cell_style();
    let mut least = vec![0.0_f64; matrix.columns];
    let mut whole = vec![0.0_f64; matrix.columns];
    for placed in matrix.cells.iter().filter(|p| p.across == 1) {
        let text = words(&placed.cell, table.header_row && placed.at.row == 0);
        let size = text_size(theme, base, &text, w);
        let col = placed.at.col;
        least[col] = least[col].max(size.width);
        whole[col] = whole[col].max(size.natural);
    }
    let total: f64 = whole.iter().sum();
    if total <= w {
        // Everything fits on one line each: the room left over is shared evenly, so columns stay near each other.
        let extra = (w - total) / matrix.columns.max(1) as f64;
        return whole.iter().map(|c| c + extra).collect();
    }
    let floor: f64 = least.iter().sum();
    if floor >= w {
        return scaled(&least, w);
    }
    // A very long line takes several lines whatever its column gets, so it does not starve the others.
    let wants: Vec<f64> = whole
        .iter()
        .zip(&least)
        .map(|(whole, least)| (whole.min(w * 0.6) - least).max(1.0))
        .collect();
    let share = (w - floor) / wants.iter().sum::<f64>();
    least
        .iter()
        .zip(&wants)
        .map(|(least, want)| least + want * share)
        .collect()
}

/// Gives new tables the column widths that suit their words, each in the box it has.
pub fn suit_columns(theme: &Theme, elements: &mut [Element]) {
    for element in elements {
        if let Element::Table(table) = element
            && let Some(w) = table.base.w.filter(|w| *w > 0.0)
        {
            table.columns = columns_for(theme, table, w);
        }
    }
}

/// The smallest type, in points, that a table is set in to fit its box.
const LEAST_POINTS: f64 = 12.0;

/// Sets the words of new tables smaller, a point at a time, until their rows fit the box they have, as a
/// text box shrinks its words. A table that does not fit in the smallest type reaches past its box.
pub fn shrink_words(theme: &Theme, elements: &mut [Element]) {
    let Some(size) = theme.text_style(theme.cell_style()).map(|s| s.size) else {
        return;
    };
    for element in elements {
        let Element::Table(table) = element else {
            continue;
        };
        let (Some(w), Some(h)) = (table.base.w, table.base.h) else {
            continue;
        };
        let mut points = size;
        while past_the_box(theme, table, w, h).is_some() && points - 1.0 >= LEAST_POINTS {
            points -= 1.0;
            let cells = table.rows.iter_mut().flat_map(|row| &mut row.cells);
            for run in cells
                .flat_map(|c| &mut c.text.paragraphs)
                .flat_map(|p| &mut p.runs)
            {
                run.size = Some(points);
            }
            table.columns = columns_for(theme, table, w);
        }
    }
}

/// Whether some words are a figure: a number with at most a sign, a currency and a short unit.
fn is_figure(words: &str) -> bool {
    let trimmed = words.trim().trim_start_matches([
        '+', '-', '−', '±', '~', '<', '>', '≈', '$', '€', '£', '¥', ' ',
    ]);
    trimmed.starts_with(|c: char| c.is_ascii_digit())
        && trimmed.split_whitespace().count() <= 3
        && trimmed.chars().filter(|c| c.is_alphabetic()).count() <= 4
}

/// Which columns hold figures and nothing else under the header: a calm theme sets those to the right.
pub fn figure_columns(table: &TableEl) -> Vec<bool> {
    let count = table.column_count();
    let Ok(matrix) = table.to_matrix() else {
        return vec![false; count];
    };
    let mut figures = vec![0_usize; count];
    let mut others = vec![false; count];
    for placed in &matrix.cells {
        if (table.header_row && placed.at.row == 0) || placed.at.col >= count {
            continue;
        }
        let words = placed.cell.text.plain_text();
        let col = placed.at.col;
        if placed.across > 1 {
            others[col] = true;
        } else if is_figure(&words) {
            figures[col] += 1;
        } else if !matches!(words.trim(), "" | "-" | "–" | "n/a") {
            others[col] = true;
        }
    }
    figures
        .iter()
        .zip(&others)
        .map(|(figures, others)| *figures > 0 && !others)
        .collect()
}

/// The paragraphs of a cell in a column of figures, set to the right where they name no side.
pub fn to_the_right(paragraphs: &mut [Paragraph]) {
    for paragraph in paragraphs.iter_mut().filter(|p| p.align.is_none()) {
        paragraph.align = Some(crate::model::Align::Right);
    }
}

#[cfg(test)]
mod tests;
