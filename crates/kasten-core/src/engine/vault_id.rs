//! A name for this vault on this computer, so that the app knows it again when
//! its folder was moved or renamed. It is kept in the cache, which goes
//! wherever the folder goes, and is in no backup: a vault restored on another
//! computer is another one.

use std::path::Path;

use super::Kasten;
use crate::error::Result;
use crate::time::Instant;

const ID_PATH: &str = ".kasten/cache/vault-id";

/// The name kept in the vault at `root`, if there is one.
pub fn vault_id_at(root: &Path) -> Option<String> {
    let text = std::fs::read_to_string(root.join(ID_PATH)).ok()?;
    let id = text.trim();
    (id.len() == 26 && id.bytes().all(|b| b.is_ascii_alphanumeric())).then(|| id.to_owned())
}

impl Kasten {
    /// This vault's name on this computer, given now when it has none.
    pub fn vault_id(&self) -> Result<String> {
        self.lock.hold(|| match vault_id_at(self.root()) {
            Some(id) => Ok(id),
            None => self.new_vault_id(),
        })
    }

    /// Gives this vault a name of its own: its folder is a copy of another
    /// vault's, which is still there under the name both have.
    pub fn rename_vault_id(&self) -> Result<String> {
        self.lock.hold(|| self.new_vault_id())
    }

    fn new_vault_id(&self) -> Result<String> {
        let id = crate::ulid_at(Instant::now().millis);
        crate::atomic::write_atomic(&self.root().join(ID_PATH), id.as_bytes())?;
        Ok(id)
    }
}
