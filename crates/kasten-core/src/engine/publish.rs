//! Published pages through the engine: what may go out, what is on the web
//! next to the vault as it is now, and the record of it. Only a person
//! publishes: an agent is refused, whatever it has been trusted with.

use super::{Change, Kasten};
use crate::error::{Error, Result};
use crate::history::Actor;
use crate::publish::record::{RECORD_PATH, Record};
use crate::publish::source::{self, Refused, Tree};
use crate::publish::{
    Item, LeftOut, LeftOutWhy, PublishAsk, PublishKind, PublishSource, Published, PublishedNow,
    Site,
};
use crate::studio::folder_of_page;
use crate::time::Instant;

fn person_only(actor: &Actor) -> Result<()> {
    if actor.is_agent() {
        return Err(Error::Invalid(
            "Only a person can put pages on the web or take them back".to_owned(),
        ));
    }
    Ok(())
}

impl Kasten {
    /// What would go out for `ask`, and what stays here and why. Reads only.
    pub fn publish_source(&self, ask: &PublishAsk) -> Result<PublishSource> {
        let record = Record::read(&self.vault)?;
        let notes = self.list()?;
        let mut source = source::gather(&self.vault, &Tree::of(&notes), ask, &record.items)?;
        if ask.kind == PublishKind::Project {
            source.left_out.extend(self.project_files(&source.path)?);
        }
        Ok(source)
    }

    /// The boards, decks, diagrams, LaTeX documents and PDFs of a project,
    /// which its pages do not take with them.
    fn project_files(&self, page: &str) -> Result<Vec<LeftOut>> {
        let Some(name) = folder_of_page(page) else {
            return Ok(Vec::new());
        };
        let folder = format!("projects/{name}");
        let left = |path: String, title: String| LeftOut {
            path,
            title,
            why: LeftOutWhy::File,
        };
        let inside = |path: &str, folder: &str| {
            path.strip_prefix(folder)
                .is_some_and(|rest| rest.starts_with('/'))
        };
        let docs = self.latex_docs()?;
        let mut out = Vec::new();
        for ext in [".canvas", ".deck", crate::diagrams::EXT, ".pdf"] {
            for file in self.vault.files_in(&folder, ext)? {
                // What a smart page or a LaTeX document is made of is not
                // named by itself.
                if crate::companions::in_folder(&file.path)
                    || docs.iter().any(|doc| inside(&file.path, &doc.folder))
                {
                    continue;
                }
                let name = file.path.rsplit('/').next().unwrap_or(&file.path);
                let title = crate::board::file_title(&self.vault, &file.path)
                    .unwrap_or_else(|| name.to_owned());
                out.push(left(file.path, title));
            }
        }
        for doc in docs {
            if inside(&doc.main_path, &folder) {
                out.push(left(doc.main_path, doc.title));
            }
        }
        Ok(out)
    }

    /// The site, and all that is on it next to what the vault holds now. The
    /// paths of an item, its own and the skipped ones, are where the notes
    /// are now; its pages are as they went out. The counts are 0 for one that
    /// is missing or locked.
    pub fn published(&self) -> Result<Published> {
        let record = Record::read(&self.vault)?;
        if record.items.is_empty() {
            return Ok(Published {
                site: record.site,
                items: Vec::new(),
            });
        }
        let notes = self.list()?;
        let tree = Tree::of(&notes);
        let items = record
            .items
            .iter()
            .map(|item| self.published_now(&record, &tree, item))
            .collect();
        Ok(Published {
            site: record.site.clone(),
            items,
        })
    }

    fn published_now(&self, record: &Record, tree: &Tree, item: &Item) -> PublishedNow {
        let mut item = item.clone();
        let skip_ids = record.skip_ids(&item.id);
        for path in &mut item.skip {
            if let Some(id) = skip_ids.get(path)
                && tree.id_at(path) != Some(id)
                && let Some(now) = tree.path_of(id)
            {
                *path = now.to_owned();
            }
        }
        let mut now = PublishedNow::default();
        if item.kind != PublishKind::Deck {
            match tree.root_of(&item) {
                Some(root) => item.path = root.path.clone(),
                None => now.missing = true,
            }
        }
        if !now.missing {
            let ask = PublishAsk {
                kind: item.kind,
                path: item.path.clone(),
                subpages: item.subpages,
                skip: item.skip.clone(),
            };
            match source::gather(&self.vault, tree, &ask, &record.items) {
                Ok(source) => {
                    let were = source::were(&source, &item);
                    for (page, was) in source.pages.iter().zip(&were) {
                        match was {
                            None => now.added += 1,
                            Some(at) if item.pages[*at].mark != page.mark => now.changed += 1,
                            Some(_) => {}
                        }
                    }
                    now.gone = item.pages.len() - were.iter().flatten().count();
                }
                Err(Refused::Missing(_)) => now.missing = true,
                Err(Refused::Locked(_)) => now.locked = true,
                // Its page does not read now. What is on the web can still be
                // taken back; publishing it again says what is wrong.
                Err(Refused::Other(_)) => {}
            }
        }
        now.item = item;
        now
    }

    /// Remembers that `item` went out to `site` just now, in place of what
    /// was remembered under its id. An item without an id gets that of the
    /// same page published before, or a new one. One commit.
    pub fn record_publish(
        &self,
        actor: &Actor,
        item: &Item,
        site: &Site,
        now: Instant,
    ) -> Result<Item> {
        person_only(actor)?;
        let notes = self.list()?;
        let tree = Tree::of(&notes);
        self.apply(actor, "record_publish", false, now.millis, |vault| {
            let mut record = Record::read(vault)?;
            record.set_site(site)?;
            let mut item = item.clone();
            item.at = now.rfc3339();
            if item.id.is_empty() {
                let first = |of: &Item| of.pages.first().and_then(|page| page.id.clone());
                let before = record.items.iter().find(|old| {
                    old.kind == item.kind
                        && old.slug == item.slug
                        && (old.path == item.path
                            || (first(old).is_some() && first(old) == first(&item)))
                });
                item.id = before.map_or_else(|| crate::ulid_at(now.millis), |old| old.id.clone());
            }
            let skip_ids = item
                .skip
                .iter()
                .filter_map(|path| Some((path.clone(), tree.id_at(path)?.to_owned())))
                .collect();
            record.put(&item, &skip_ids)?;
            record.write(vault)?;
            Ok(Change {
                message: format!("publish: {}", item.title),
                paths: vec![RECORD_PATH.to_owned()],
                value: item,
            })
        })
    }

    /// Forgets the item `id`, whose pages were taken off the site, and gives
    /// what was remembered. One commit.
    pub fn forget_publish(&self, actor: &Actor, id: &str, now: Instant) -> Result<Item> {
        person_only(actor)?;
        self.apply(actor, "forget_publish", false, now.millis, |vault| {
            let mut record = Record::read(vault)?;
            let item = record.take(id).ok_or_else(|| {
                Error::Invalid("This is not in the list of what is published".to_owned())
            })?;
            record.write(vault)?;
            Ok(Change {
                message: format!("publish: take back {}", item.title),
                paths: vec![RECORD_PATH.to_owned()],
                value: item,
            })
        })
    }

    /// Remembers which repository and address pages go to. One commit; none
    /// when it is that one already. Refused while pages are on another site.
    pub fn set_publish_site(&self, actor: &Actor, site: &Site, now: Instant) -> Result<()> {
        person_only(actor)?;
        self.apply(actor, "set_publish_site", false, now.millis, |vault| {
            let mut record = Record::read(vault)?;
            if record.site.as_ref() == Some(site) {
                return Ok(Change {
                    message: String::new(),
                    paths: Vec::new(),
                    value: (),
                });
            }
            record.set_site(site)?;
            record.write(vault)?;
            Ok(Change {
                message: format!("publish: pages go to {}", site.repo),
                paths: vec![RECORD_PATH.to_owned()],
                value: (),
            })
        })
    }
}
