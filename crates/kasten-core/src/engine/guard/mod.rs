//! The watch over an agent's session through the engine: its start and end
//! (`sessions`), whose change from outside is whose and what is put back by
//! itself (`watch`), what it did and taking that back (`report`), the files
//! that tell agents the rules (`files`) and the copy it may work in (`copy`).

mod copy;
mod copy_apply;
mod copy_changes;
mod copy_weigh;
mod files;
mod report;
mod sessions;
mod shelter;
mod watch;

pub(in crate::engine) use shelter::Shelter;
