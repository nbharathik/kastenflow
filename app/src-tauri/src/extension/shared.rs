//! What the server and the commands share: the paired list, the code waiting,
//! the limits, whether the door is open, and what the app lends (the open
//! vault, a way to tell the window something was written, and the web).

use std::sync::atomic::AtomicBool;
use std::sync::{Arc, Mutex, MutexGuard};

use kasten_core::Kasten;
use serde_json::Value;

use super::limit::Limits;
use super::pairing::Pairing;
use super::pdfs::{PdfFn, Pdfs};
use super::repeats::Repeats;
use super::store::Store;

/// The open vault, or why none is open.
pub(super) type VaultFn = Box<dyn Fn() -> Result<Arc<Kasten>, String> + Send + Sync>;
/// Tells the window which files a capture wrote.
pub(super) type ChangedFn = Box<dyn Fn(Vec<String>) + Send + Sync>;
/// Hands the window a paper the extension found, `{ url, title, meta }`, to
/// check and add; nothing is written for it.
pub(super) type PaperFn = Box<dyn Fn(Value) + Send + Sync>;

/// Keeps the pictures of what was just saved: the note's path, the page's
/// address and the pictures' own. It returns at once and they come later.
pub(super) type PicturesFn = Box<dyn Fn(Arc<Kasten>, &str, &str, Vec<String>) + Send + Sync>;

pub(super) struct Shared {
    pub vault: VaultFn,
    pub changed: ChangedFn,
    /// Where a paper goes; none until the app lends it (and in tests that do not need it).
    pub papers: Option<PaperFn>,
    /// Fetches a PDF, and the pictures of a capture; none until the app lends them.
    pub pdfs: Option<PdfFn>,
    pub pictures: Option<PicturesFn>,
    pub store: Mutex<Store>,
    pub pairing: Mutex<Pairing>,
    pub limits: Mutex<Limits>,
    /// The clips that came in lately, to know one that is sent twice.
    pub repeats: Mutex<Repeats>,
    /// The PDFs being fetched, and how the last ones went.
    pub fetching: Mutex<Pdfs>,
    /// The switch in Settings: while off, every request is refused.
    pub on: AtomicBool,
}

impl Shared {
    pub fn new(
        vault: VaultFn,
        changed: ChangedFn,
        store: Store,
        pairing: Pairing,
        limits: Limits,
    ) -> Shared {
        Shared {
            vault,
            changed,
            papers: None,
            pdfs: None,
            pictures: None,
            store: Mutex::new(store),
            pairing: Mutex::new(pairing),
            limits: Mutex::new(limits),
            repeats: Mutex::default(),
            fetching: Mutex::default(),
            on: AtomicBool::new(false),
        }
    }
}

/// A lock that a panic elsewhere did not poison for good.
pub(super) fn held<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(|e| e.into_inner())
}
