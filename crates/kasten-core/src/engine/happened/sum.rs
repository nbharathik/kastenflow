//! Counts per project and per agent, and the order of every list.

use std::collections::{BTreeMap, HashMap};

use super::{Happened, HappenedAgent, HappenedPage, HappenedProject};
use crate::engine::Kasten;
use crate::note::NoteMeta;

impl Kasten {
    /// Counts per project and per agent, and the order of every list.
    pub(super) fn sum_up(&self, notes: &[NoteMeta], out: &mut Happened) {
        let newest =
            |a: &HappenedPage, b: &HappenedPage| b.at.cmp(&a.at).then_with(|| a.path.cmp(&b.path));
        out.written.sort_by(newest);
        out.changed.sort_by(newest);
        out.journal
            .sort_by(|a, b| b.day.cmp(&a.day).then_with(|| a.path.cmp(&b.path)));
        out.done.sort_by(|a, b| {
            b.at.cmp(&a.at)
                .then_with(|| a.path.cmp(&b.path))
                .then_with(|| a.text.cmp(&b.text))
        });
        let mut projects: BTreeMap<String, HappenedProject> = std::mem::take(&mut out.projects)
            .into_iter()
            .map(|p| (p.folder.clone(), p))
            .collect();
        let mut count = |folder: &Option<String>, add: fn(&mut HappenedProject)| {
            if let Some(folder) = folder {
                add(projects.entry(folder.clone()).or_default());
            }
        };
        out.written
            .iter()
            .for_each(|p| count(&p.project, |x| x.written += 1));
        out.changed
            .iter()
            .for_each(|p| count(&p.project, |x| x.changed += 1));
        out.journal
            .iter()
            .for_each(|p| count(&p.project, |x| x.changed += 1));
        out.done
            .iter()
            .for_each(|p| count(&p.project, |x| x.done += 1));
        let pages: HashMap<&str, &NoteMeta> = notes.iter().map(|n| (n.path.as_str(), n)).collect();
        out.projects = projects
            .into_iter()
            .filter_map(|(folder, mut p)| {
                p.path = format!("projects/{folder}/_project.md");
                let page = pages.get(p.path.as_str())?;
                p.title = page.title.clone();
                p.icon = page.icon.clone();
                p.folder = folder;
                (p.written + p.changed + p.done + p.moves.len() > 0).then_some(p)
            })
            .collect();
        out.projects.sort_by_key(|p| p.title.to_lowercase());
        for todo in &out.done {
            if let Some(client) = &todo.agent {
                match out.agents.iter_mut().find(|a| a.client == *client) {
                    Some(agent) => agent.done += 1,
                    None => out.agents.push(HappenedAgent {
                        client: client.clone(),
                        paths: Vec::new(),
                        done: 1,
                    }),
                }
            }
        }
        out.agents.sort_by_key(|a| a.client.to_lowercase());
    }
}
