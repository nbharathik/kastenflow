//! Notes and to-dos narrowed in the index itself, by tag, project and type,
//! so a page that asks for one tag does not make the app read every note.

use rusqlite::{ToSql, params_from_iter};

use super::Index;
use super::query::{META_COLUMNS, TaskRow, meta_of};
use crate::error::Result;
use crate::note::NoteMeta;

/// What a list of notes is narrowed by; what is `None` does not narrow.
/// Templates and AI actions are never among them.
#[derive(Debug, Clone, Copy, Default)]
pub struct NoteFilter<'a> {
    /// A tag, whatever its case.
    pub tag: Option<&'a str>,
    /// A project's folder name.
    pub project: Option<&'a str>,
    /// A note type (`card`, `journal`).
    pub kind: Option<&'a str>,
    /// Only the most lately changed so many, the newest first; every note,
    /// by path, when not given.
    pub newest: Option<usize>,
}

/// What a list of to-dos is narrowed by.
#[derive(Debug, Clone, Copy, Default)]
pub struct TaskFilter<'a> {
    pub tag: Option<&'a str>,
    /// The folder of a project: to-dos in its notes.
    pub project: Option<&'a str>,
    pub done: Option<bool>,
}

/// The conditions of a query with their values, each a `?` in turn.
#[derive(Default)]
struct Narrow {
    sql: String,
    values: Vec<Box<dyn ToSql>>,
}

impl Narrow {
    fn and(&mut self, condition: &str, value: impl ToSql + 'static) {
        self.sql.push_str(" AND ");
        self.sql.push_str(condition);
        self.values.push(Box::new(value));
    }

    /// Tags are kept trimmed and in lower case.
    fn tag(&mut self, tag: Option<&str>) {
        if let Some(tag) = tag {
            self.and(
                "n.num IN (SELECT num FROM tags WHERE tag = ?)",
                tag.trim().to_lowercase(),
            );
        }
    }
}

impl Index {
    /// The notes `filter` asks for.
    pub fn notes_like(&self, filter: &NoteFilter) -> Result<Vec<NoteMeta>> {
        let mut narrow = Narrow::default();
        narrow.tag(filter.tag);
        if let Some(project) = filter.project {
            narrow.and("n.project = ?", project.to_owned());
        }
        if let Some(kind) = filter.kind {
            narrow.and("n.kind = ?", kind.to_owned());
        }
        let order = match filter.newest {
            Some(most) => {
                narrow
                    .values
                    .push(Box::new(i64::try_from(most).unwrap_or(i64::MAX)));
                "n.modified DESC, n.path LIMIT ?"
            }
            None => "n.path",
        };
        let mut stmt = self.conn.prepare_cached(&format!(
            "SELECT {META_COLUMNS} FROM notes n
             WHERE n.kind NOT IN ('template', 'ai-action', 'automation'){} ORDER BY {order}",
            narrow.sql
        ))?;
        let rows = stmt.query_map(params_from_iter(&narrow.values), meta_of)?;
        Ok(rows.collect::<std::result::Result<_, _>>()?)
    }

    /// The to-dos `filter` asks for, each with its note's id, in the order of
    /// `tasks`.
    pub fn tasks_like(&self, filter: &TaskFilter) -> Result<Vec<(Option<String>, TaskRow)>> {
        let mut narrow = Narrow::default();
        narrow.tag(filter.tag);
        if let Some(project) = filter.project {
            // Everything under the folder: `/` is followed by `0` in the order of paths.
            narrow.and("n.path >= ?", format!("projects/{project}/"));
            narrow.and("n.path < ?", format!("projects/{project}0"));
        }
        if let Some(done) = filter.done {
            narrow.and("t.done = ?", done);
        }
        let mut stmt = self.conn.prepare_cached(&format!(
            "SELECT n.id, n.path, n.title, n.icon, t.line, t.done, t.text, t.due, t.at
             FROM tasks t JOIN notes n ON n.num = t.num
             WHERE n.kind NOT IN ('template', 'ai-action', 'automation'){}
             ORDER BY n.modified DESC, n.path, t.line",
            narrow.sql
        ))?;
        let rows = stmt.query_map(params_from_iter(&narrow.values), |r| {
            Ok((
                r.get(0)?,
                TaskRow {
                    path: r.get(1)?,
                    title: r.get(2)?,
                    icon: r.get(3)?,
                    line: r.get(4)?,
                    done: r.get(5)?,
                    text: r.get(6)?,
                    due: r.get(7)?,
                    at: r.get(8)?,
                },
            ))
        })?;
        Ok(rows.collect::<std::result::Result<_, _>>()?)
    }
}
