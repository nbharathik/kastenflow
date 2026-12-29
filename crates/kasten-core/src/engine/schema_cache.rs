//! The tags' files, read once and kept while they are as they were. Rows,
//! filters and every write of a property ask for them, so they are looked for
//! in `tags/` alone and only a file whose time or size changed is read again.

use std::sync::Arc;

use super::Kasten;
use super::file_cache::Entry;
use crate::error::Result;
use crate::tags::{TagSchema, read_schema, schema_files};

impl Kasten {
    /// Every tag schema in `tags/`, in path order; a file that does not parse
    /// is left out.
    pub fn tag_schemas(&self) -> Result<Vec<TagSchema>> {
        let found = schema_files(&self.vault)?;
        let (since, mut slots) = {
            let cache = self.file_cache();
            let slots: Vec<Option<Option<Arc<TagSchema>>>> = found
                .iter()
                .map(|stat| {
                    let kept = cache.schemas.get(&stat.path)?;
                    kept.holds(stat).then(|| kept.facts.clone())
                })
                .collect();
            (cache.forgotten, slots)
        };
        let fresh: Vec<usize> = (0..found.len()).filter(|&at| slots[at].is_none()).collect();
        for &at in &fresh {
            slots[at] = Some(read_schema(&self.vault, &found[at].path).map(Arc::new));
        }
        let mut cache = self.file_cache();
        // A change counted while the files were read may have made them old.
        if cache.forgotten == since {
            for &at in &fresh {
                let stat = &found[at];
                cache.schemas.insert(
                    stat.path.clone(),
                    Entry {
                        modified: stat.modified,
                        size: stat.size,
                        facts: slots[at].clone().flatten(),
                    },
                );
            }
        }
        cache
            .schemas
            .retain(|path, _| found.iter().any(|stat| stat.path == *path));
        drop(cache);
        Ok(slots
            .into_iter()
            .filter_map(|slot| slot.flatten().map(|schema| (*schema).clone()))
            .collect())
    }
}
