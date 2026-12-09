//! The check an op makes when it is given the hash of the file as the person
//! last read it: a change to a file that has moved on since is not made.

use crate::error::{Error, Result};
use crate::vault::Vault;

/// Refuses when `base_hash` is given and the note at `path` no longer has it.
/// `None` says the caller does not care, as in the other ops that take a base.
pub(crate) fn require(vault: &Vault, path: &str, base_hash: Option<&str>) -> Result<()> {
    let Some(base) = base_hash else {
        return Ok(());
    };
    if vault.read(path)?.hash != base {
        return Err(Error::Invalid(
            "This page changed since you read it, so nothing was changed. Open it again and make the change once more"
                .to_owned(),
        ));
    }
    Ok(())
}
