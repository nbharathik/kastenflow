//! What a change names: the pages it writes, moves or takes away, and the
//! changes of its plan it leans on.

use super::{NEW, PlanChange, What};

impl What {
    /// The pages the change writes, moves or takes away.
    pub fn touched(&self) -> Vec<&str> {
        match self {
            What::NewPage { .. } => vec![],
            What::Move { path, .. }
            | What::Rename { path, .. }
            | What::Nest { path, .. }
            | What::Tag { path, .. }
            | What::Split { path, .. }
            | What::Trash { path }
            | What::Link { path, .. }
            | What::FixLink { path, .. }
            | What::Layout { path, .. } => vec![path],
            What::LiftTasks { path, into, .. } => vec![path, into],
            What::Merge { into, from } => std::iter::once(into)
                .chain(from)
                .map(String::as_str)
                .collect(),
        }
    }

    /// The page the change puts or points something to, beside those it touches.
    pub fn goal(&self) -> Option<&str> {
        match self {
            What::NewPage { parent, .. } | What::Nest { parent, .. } => parent.as_deref(),
            What::Link { to, .. } | What::FixLink { to, .. } => Some(to),
            _ => None,
        }
    }

    /// The page that has to stay for the change to make sense.
    pub(crate) fn leans_on(&self) -> Option<&str> {
        match self {
            What::Merge { into, .. } | What::LiftTasks { into, .. } => Some(into),
            What::Split { path, .. } => Some(path),
            other => other.goal(),
        }
    }

    /// Every page the change names, but those the plan makes.
    pub fn pages(&self) -> Vec<&str> {
        let mut all = self.touched();
        all.extend(self.goal());
        all.retain(|page| !page.starts_with(NEW));
        all
    }

    /// The changes that make the pages this one names.
    pub(crate) fn makers(&self) -> Vec<&str> {
        self.touched()
            .into_iter()
            .chain(self.goal())
            .filter_map(|page| page.strip_prefix(NEW))
            .collect()
    }

    /// The pages that go to the trash.
    pub(crate) fn gone(&self) -> &[String] {
        match self {
            What::Merge { from, .. } => from,
            What::Trash { path } => std::slice::from_ref(path),
            _ => &[],
        }
    }

    /// The pages that are somewhere else afterwards, or gone.
    pub(crate) fn moved(&self) -> &[String] {
        match self {
            What::Move { path, .. } | What::Nest { path, .. } => std::slice::from_ref(path),
            other => other.gone(),
        }
    }
}

impl PlanChange {
    /// The change in words, `title` telling the title of a page.
    pub fn words(&self, title: &dyn Fn(&str) -> String) -> String {
        let quoted = |page: &str| format!("“{}”", title(page));
        let list = |items: &[String]| items.join(", ");
        match &self.what {
            What::NewPage { title, .. } => format!("New page “{}”", title.trim()),
            What::Move { path, project } => match project {
                Some(project) => format!("Move {} to the project “{project}”", quoted(path)),
                None => format!("Move {} to the library", quoted(path)),
            },
            What::Rename { path, title } => {
                format!("Rename {} to “{}”", quoted(path), title.trim())
            }
            What::Nest { path, parent } => match parent {
                Some(parent) => format!("Put {} inside {}", quoted(path), quoted(parent)),
                None => format!("Take {} out of its page", quoted(path)),
            },
            What::Tag { path, add, remove } => {
                let mut parts = Vec::new();
                if !add.is_empty() {
                    parts.push(format!("add {}", list(add)));
                }
                if !remove.is_empty() {
                    parts.push(format!("remove {}", list(remove)));
                }
                format!("Tags of {}: {}", quoted(path), parts.join(", "))
            }
            What::Merge { into, from } => {
                let from: Vec<String> = from.iter().map(|page| quoted(page)).collect();
                format!("Merge {} into {}", from.join(", "), quoted(into))
            }
            What::Split { path, .. } => format!("Split {} at its headings", quoted(path)),
            What::Trash { path } => format!("Move {} to the trash", quoted(path)),
            What::Link { path, to, .. } => format!("Link {} to {}", quoted(path), quoted(to)),
            What::FixLink { path, target, to } => {
                format!("In {}, point “{target}” to {}", quoted(path), quoted(to))
            }
            What::LiftTasks { path, into, .. } => {
                format!("Move tasks from {} to {}", quoted(path), quoted(into))
            }
            What::Layout { path, layout } => format!(
                "Layout of {}: {}",
                quoted(path),
                layout.as_deref().unwrap_or("the usual one")
            ),
        }
    }
}
