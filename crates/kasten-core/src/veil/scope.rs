//! Whose eyes the vault is read with. What an AI asks for runs in `looking`,
//! and the files and the index leave out what is hidden for as long. The
//! engine's own work in between (a write that keeps links right, the index
//! catching up) runs in `lifted` and sees everything. Both hold for the thread
//! they are called on.

use std::cell::RefCell;
use std::sync::Arc;

use super::Veil;

thread_local! {
    static EYES: RefCell<Vec<Option<Arc<Veil>>>> = const { RefCell::new(Vec::new()) };
}

/// Takes the last look away again, also when the work panics.
struct Look;

impl Drop for Look {
    fn drop(&mut self) {
        EYES.with(|eyes| eyes.borrow_mut().pop());
    }
}

fn with<T>(veil: Option<Arc<Veil>>, work: impl FnOnce() -> T) -> T {
    EYES.with(|eyes| eyes.borrow_mut().push(veil));
    let _look = Look;
    work()
}

/// Runs `work` as an AI sees the vault.
pub(crate) fn looking<T>(veil: Arc<Veil>, work: impl FnOnce() -> T) -> T {
    with(Some(veil), work)
}

/// Runs `work` as the engine and the person see it.
pub(crate) fn lifted<T>(work: impl FnOnce() -> T) -> T {
    with(None, work)
}

/// The veil an AI looks through now; `None` for everybody else.
pub(crate) fn veil() -> Option<Arc<Veil>> {
    EYES.with(|eyes| eyes.borrow().last().cloned().flatten())
}

/// Whether `path` is kept from who looks now.
pub(crate) fn hidden(path: &str) -> bool {
    veil().is_some_and(|veil| veil.hides(path))
}

/// Leaves out of `list` what is kept from who looks now.
pub(crate) fn sift<T>(list: &mut Vec<T>, path: impl Fn(&T) -> &str) {
    if let Some(veil) = veil().filter(|veil| !veil.is_empty()) {
        list.retain(|each| !veil.hides(path(each)));
    }
}
