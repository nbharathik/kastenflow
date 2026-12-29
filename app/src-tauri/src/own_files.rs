//! The small files KastenFlow keeps for itself, outside every vault: which
//! vault was open, what may run, who is paired, limits. One that is damaged (a
//! hand edit gone wrong, half a file after a crash) is never written over with
//! an empty one: what it held is kept beside it first, and the person is told.
//! One that cannot be read now stays as it is, and a change is refused.

use std::io;
use std::path::Path;
use std::sync::Mutex;

use serde::Serialize;
use serde::de::DeserializeOwned;

use crate::chat::store::disk::write_atomic;

/// What went wrong with these files since the app started, a sentence each.
static NOTICES: Mutex<Vec<String>> = Mutex::new(Vec::new());

/// The sentences to show the person.
pub fn notices() -> Vec<String> {
    NOTICES.lock().unwrap_or_else(|e| e.into_inner()).clone()
}

fn tell(notice: String) {
    let mut notices = NOTICES.lock().unwrap_or_else(|e| e.into_inner());
    if !notices.contains(&notice) {
        notices.push(notice);
    }
}

/// What `path` holds, to look at: the defaults when there is no such file or
/// it does not read.
pub fn load<T: DeserializeOwned + Default>(path: &Path) -> T {
    load_or(path, |_| T::default())
}

/// `load`, with what `rest` still makes of a damaged file.
pub fn load_or<T: DeserializeOwned + Default>(path: &Path, rest: impl FnOnce(&[u8]) -> T) -> T {
    read(path, rest, false).unwrap_or_else(|err| {
        tell(format!("{err}. KastenFlow goes on without it for now"));
        T::default()
    })
}

/// What `path` holds, to change and write back with `save`. An error when it is
/// there and cannot be read now.
pub fn to_change<T: DeserializeOwned + Default>(path: &Path) -> io::Result<T> {
    to_change_or(path, |_| T::default())
}

/// `to_change`, with what `rest` still makes of a damaged file.
pub fn to_change_or<T: DeserializeOwned + Default>(
    path: &Path,
    rest: impl FnOnce(&[u8]) -> T,
) -> io::Result<T> {
    read(path, rest, true)
}

/// Writes `value` to `path` in one step, for a caller that read it with
/// `to_change`.
pub fn save<T: Serialize>(path: &Path, value: &T) -> io::Result<()> {
    let text = serde_json::to_string_pretty(value).map_err(io::Error::other)?;
    write_atomic(path, text.as_bytes())?;
    // The folder's entry for it too, where the system allows.
    #[cfg(unix)]
    if let Some(Ok(folder)) = path.parent().map(std::fs::File::open) {
        let _ = folder.sync_all();
    }
    Ok(())
}

/// Writes `value` to `path` whatever is there, but not over a damaged file
/// without keeping what it held.
pub fn replace<T: Serialize + DeserializeOwned + Default>(
    path: &Path,
    value: &T,
) -> io::Result<()> {
    to_change::<T>(path)?;
    save(path, value)
}

/// `changes`: something will be written in the file's place, so what a damaged
/// one held has to be safe first.
fn read<T: DeserializeOwned + Default>(
    path: &Path,
    rest: impl FnOnce(&[u8]) -> T,
    changes: bool,
) -> io::Result<T> {
    let name = path.file_name().unwrap_or_default().to_string_lossy();
    let held = kasten_core::in_use::read_if_there(path)
        .map_err(|err| io::Error::new(err.kind(), format!("{name} could not be read: {err}")))?;
    let Some(bytes) = held else {
        return Ok(T::default());
    };
    if let Ok(value) = serde_json::from_slice(&bytes) {
        return Ok(value);
    }
    let lost = format!(
        "KastenFlow could not read its own file {name}, so some of your choices may be back to the usual ones"
    );
    if bytes.is_empty() {
        tell(lost);
        return Ok(T::default());
    }
    match kasten_core::keep_aside(path, &bytes) {
        Ok(copy) => tell(format!(
            "{lost}. What it held is kept as {}",
            copy.display()
        )),
        Err(err) if changes => return Err(err),
        Err(_) => tell(lost),
    }
    Ok(rest(&bytes))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::BTreeMap;
    use std::fs;

    #[test]
    fn a_file_that_does_not_read_is_kept_and_one_out_of_reach_is_left() {
        let dir = std::env::temp_dir().join(format!("kasten-own-files-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        type Kept = BTreeMap<String, u32>;
        let one = |n: u32| Kept::from([("one".to_owned(), n)]);
        let file = dir.join("choices.json");
        assert_eq!(to_change::<Kept>(&file).unwrap(), Kept::new());

        fs::write(&file, "{ \"one\": 1, ").unwrap();
        assert_eq!(load::<Kept>(&file), Kept::new());
        assert_eq!(fs::read_to_string(&file).unwrap(), "{ \"one\": 1, ");
        replace(&file, &one(2)).unwrap();
        assert_eq!(load::<Kept>(&file), one(2));
        let copy = dir.join("choices.unreadable.json");
        assert_eq!(fs::read_to_string(&copy).unwrap(), "{ \"one\": 1, ");
        assert!(
            notices()
                .iter()
                .any(|n| n.contains(&copy.display().to_string()))
        );

        // A folder in its place cannot be read as a file, whoever asks: the
        // change stops there, before it writes anything.
        let away = dir.join("away.json");
        fs::create_dir(&away).unwrap();
        let refused = replace(&away, &one(3)).unwrap_err().to_string();
        assert!(refused.contains("away.json could not be read"), "{refused}");
        assert!(to_change::<Kept>(&away).is_err() && away.is_dir());
        let _ = fs::remove_dir_all(&dir);
    }
}
