//! Off-site backup: pushing to the private remote, never forcing, and the
//! status the status bar shows.

use git2::{ErrorClass, PushOptions, RemoteCallbacks};
use serde::Serialize;

use super::auth::{GitToken, credentials};
use super::{History, check_remote, plain};
use crate::backup::{BackupNotice, LargeFile, SkippedFile};
use crate::error::{Error, Result};

/// How the backup stands, for the status bar dot.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum BackupState {
    /// No remote set up, or no history.
    Off,
    /// Pushed within a day.
    Ok,
    /// Last push over 24 hours ago.
    Stale,
    /// Over 72 hours without a push, or the backup has failed for 6 hours or
    /// refused three pushes (`BackupStatus::notice`).
    Failing,
    /// The config names a remote that no one confirmed on this computer,
    /// so nothing is pushed yet.
    Unconfirmed,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupStatus {
    pub state: BackupState,
    /// Milliseconds since the Unix epoch.
    pub last_push: Option<u64>,
    pub failures: u32,
    pub last_error: Option<String>,
    /// The last push was refused because the backup has changes this
    /// computer lacks: Get latest first.
    pub behind: bool,
    /// The backup's server could not be reached at the last try.
    pub offline: bool,
    /// A sync is under way.
    pub syncing: bool,
    /// When this computer and the backup last held the same (milliseconds
    /// since the Unix epoch).
    pub last_sync: Option<u64>,
    /// Local commits the backup lacks.
    pub unpushed: u32,
    /// Changes are waiting to go to the backup.
    pub waiting: bool,
    /// The backup no longer holds history this computer sent it (it was
    /// rewritten): pushes have stopped.
    pub lost_history: bool,
    /// The safety branch this computer's full history was last saved to.
    pub recovered_branch: Option<String>,
    /// Files left out of history for their size (over 100 MiB).
    pub skipped: Vec<SkippedFile>,
    /// Files history could not take in for another reason, and why: they are
    /// in no backup until they can be read.
    pub left_out: Vec<super::LeftOut>,
    /// Files in history at 50 MiB or more.
    pub warn: Vec<LargeFile>,
    /// Bytes the history takes on this computer, when known.
    pub repo_size: Option<u64>,
    /// When the weekly check last found the backup whole (milliseconds since
    /// the Unix epoch).
    pub verified_at: Option<u64>,
    /// Something the person should hear now: the backup has failed for 6
    /// hours, or a push was refused three times.
    pub notice: Option<BackupNotice>,
}

const DAY: u64 = 24 * 60 * 60 * 1000;

/// The most of what a server prints during a push that is kept: enough for its reason.
const TOLD: usize = 8 * 1024;

/// Why a push over newer changes is refused, and what to do.
pub(crate) const BEHIND: &str = "The backup has changes this computer doesn't have yet, so nothing was pushed; get the latest first";

impl BackupStatus {
    pub fn judge(
        remote: bool,
        last_push: Option<u64>,
        failures: u32,
        last_error: Option<String>,
        now: u64,
    ) -> BackupStatus {
        let state = match (remote, last_push) {
            (false, _) => BackupState::Off,
            _ if failures >= 3 => BackupState::Failing,
            (true, None) => {
                if failures > 0 {
                    BackupState::Failing
                } else {
                    BackupState::Stale
                }
            }
            (true, Some(at)) if now.saturating_sub(at) > 3 * DAY => BackupState::Failing,
            (true, Some(at)) if now.saturating_sub(at) > DAY => BackupState::Stale,
            (true, Some(_)) => BackupState::Ok,
        };
        BackupStatus {
            state,
            last_push,
            failures,
            last_error,
            behind: false,
            offline: false,
            syncing: false,
            last_sync: last_push,
            unpushed: 0,
            waiting: false,
            lost_history: false,
            recovered_branch: None,
            skipped: Vec::new(),
            left_out: Vec::new(),
            warn: Vec::new(),
            repo_size: None,
            verified_at: None,
            notice: None,
        }
    }
}

impl History {
    /// A handle of its own for work on the network, so the shared one, which
    /// every commit needs, is never held while the network is slow.
    pub(super) fn own_repo(&self) -> Result<git2::Repository> {
        super::folder::has_git_folder(&self.root)?;
        let path = self.repo().path().to_owned();
        let repo = git2::Repository::open(path)?;
        // Neither helper programs nor TLS/proxy settings come from a vault.
        repo.set_config(&super::auth::machine_config()?)?;
        Ok(repo)
    }

    /// Checks the remote answers, without changing anything there.
    pub fn reach(&self, url: &str) -> Result<()> {
        self.reach_as(url, None)
    }

    /// `reach`, signing in with `token` where it is for that server.
    pub fn reach_as(&self, url: &str, token: Option<&GitToken>) -> Result<()> {
        check_remote(url)?;
        self.knock(url, token)
    }

    /// `reach_as`, at an address that was checked.
    fn knock(&self, url: &str, token: Option<&GitToken>) -> Result<()> {
        let repo = self.own_repo()?;
        let config = repo.config()?;
        let mut remote = repo.remote_anonymous(url)?;
        let mut callbacks = RemoteCallbacks::new();
        let mut attempts = 0;
        callbacks.credentials(move |url, username, allowed| {
            attempts += 1;
            credentials(&config, url, username, allowed, token, attempts)
        });
        let connection = remote.connect_auth(git2::Direction::Fetch, Some(callbacks), None);
        connection.map(drop).map_err(|err| plain::said(&err, url))
    }

    /// Pushes the current branch to `url`. A remote that has commits this
    /// vault lacks is left alone and the push fails.
    pub fn push(&self, url: &str) -> Result<Option<String>> {
        self.push_as(url, None)
    }

    /// `push`, signing in with `token` where it is for that server.
    pub fn push_as(&self, url: &str, token: Option<&GitToken>) -> Result<Option<String>> {
        let branch = self.branch()?;
        self.push_branch_to(url, token, &branch, &branch)
    }

    /// Pushes the local branch `local` to the branch `remote` on `url`. Never
    /// forced: a branch that holds other history is left alone and the push
    /// fails.
    pub(crate) fn push_branch_to(
        &self,
        url: &str,
        token: Option<&GitToken>,
        local: &str,
        remote: &str,
    ) -> Result<Option<String>> {
        check_remote(url)?;
        self.send(url, token, local, remote)
    }

    /// `push_branch_to`, at an address that was checked.
    fn send(
        &self,
        url: &str,
        token: Option<&GitToken>,
        local: &str,
        remote: &str,
    ) -> Result<Option<String>> {
        let repo = self.own_repo()?;
        let config = repo.config()?;
        let mut connection = repo.remote_anonymous(url)?;
        let mut attempts = 0;
        let mut rejected: Option<String> = None;
        // What the server prints meanwhile, where it says why it turns a push down.
        let mut told = String::new();
        // The commit that went, which a commit made during the upload is not.
        let mut sent = self.head();
        // Whether the backup has the newest entry. Git would still send a pack
        // with nothing in it, always the same file, which Windows does not
        // replace in a backup folder: the push after the next would fail.
        let mut nothing_new = false;
        let pushed = {
            let mut callbacks = RemoteCallbacks::new();
            callbacks.credentials(|url, username, allowed| {
                attempts += 1;
                credentials(&config, url, username, allowed, token, attempts)
            });
            callbacks.push_update_reference(|_, status| {
                if let Some(why) = status {
                    rejected = Some(why.to_owned());
                }
                Ok(())
            });
            callbacks.sideband_progress(|printed| {
                if told.len() < TOLD {
                    told.push_str(&String::from_utf8_lossy(printed));
                }
                true
            });
            callbacks.push_negotiation(|updates| {
                if let Some(update) = updates.first() {
                    sent = Some(update.dst().to_string());
                    nothing_new = update.src() == update.dst();
                }
                if nothing_new {
                    return Err(git2::Error::from_str("nothing new to send"));
                }
                Ok(())
            });
            let mut options = PushOptions::new();
            options.remote_callbacks(callbacks);
            // No leading `+`: a non-fast-forward push is refused, never forced.
            let refspec = format!("refs/heads/{local}:refs/heads/{remote}");
            connection.push(&[refspec.as_str()], Some(&mut options))
        };
        if nothing_new {
            return Ok(sent);
        }
        match (pushed, rejected) {
            (Err(err), _) if err.code() == git2::ErrorCode::NotFastForward => {
                Err(Error::Backup(BEHIND.into()))
            }
            // The server took none of it, and printed why.
            (Err(err), _) if err.message().contains("unpacking the sent packfile") => {
                Err(plain::refused(err.message(), &told, url))
            }
            // Not on the way there: an object here cannot be read.
            (Err(err), _)
                if matches!(
                    err.class(),
                    ErrorClass::Odb | ErrorClass::Object | ErrorClass::Tree | ErrorClass::Zlib
                ) =>
            {
                Err(err.into())
            }
            (Err(err), _) => Err(plain::said(&err, url)),
            (Ok(()), Some(why)) => Err(plain::refused(&why, &told, url)),
            (Ok(()), None) => Ok(sent),
        }
    }
}

#[cfg(test)]
mod tests {
    use std::io::{BufRead, BufReader, Read, Write};
    use std::net::TcpListener;
    use std::path::PathBuf;

    use super::*;

    /// A git server on this computer for one test: each request gets the
    /// status, content type and body that `answer` gives for its first line.
    fn serve(answer: impl Fn(&str) -> (u16, &'static str, Vec<u8>) + Send + 'static) -> String {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let at = listener.local_addr().unwrap();
        std::thread::spawn(move || {
            for mut stream in listener.incoming().flatten() {
                let mut reader = BufReader::new(stream.try_clone().unwrap());
                let mut line = |max: &mut String| reader.read_line(max).unwrap_or(0);
                let mut first = String::new();
                line(&mut first);
                let (mut length, mut chunked) = (0, false);
                loop {
                    let mut header = String::new();
                    if line(&mut header) <= 2 {
                        break;
                    }
                    let header = header.to_ascii_lowercase();
                    if let Some(count) = header.strip_prefix("content-length:") {
                        length = count.trim().parse().unwrap_or(0);
                    }
                    chunked |= header.contains("chunked");
                }
                loop {
                    let mut size = length;
                    if chunked {
                        let mut digits = String::new();
                        reader.read_line(&mut digits).unwrap_or(0);
                        size = usize::from_str_radix(digits.trim(), 16).unwrap_or(0);
                    }
                    // Each chunk ends with a line break of its own.
                    let mut body = vec![0; if chunked { size + 2 } else { size }];
                    if reader.read_exact(&mut body).is_err() || !chunked || size == 0 {
                        break;
                    }
                }
                let (status, kind, body) = answer(&first);
                let head = format!(
                    "HTTP/1.1 {status} Test\r\nContent-Type: {kind}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                    body.len()
                );
                let _ = stream.write_all(&[head.as_bytes(), &body].concat());
            }
        });
        format!("http://{at}/ada/notes.git")
    }

    /// One line of git's protocol: its length in four hex digits, then itself.
    fn pkt(line: &[u8]) -> Vec<u8> {
        [format!("{:04x}", line.len() + 4).as_bytes(), line].concat()
    }

    /// A folder with history, gone again when the test ends.
    struct Vault(PathBuf);

    impl Vault {
        fn new(name: &str) -> (Vault, History) {
            let root = std::env::temp_dir().join(format!(
                "kasten-push-{name}-{}",
                crate::ulid_at(crate::Instant::now().millis)
            ));
            std::fs::create_dir_all(&root).unwrap();
            std::fs::write(root.join("a.md"), "A page\n").unwrap();
            let history = History::init(&root, "Test").unwrap();
            (Vault(root), history)
        }
    }

    impl Drop for Vault {
        fn drop(&mut self) {
            // Only the test's own folder under the system temp folder.
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn what_a_server_answers_is_said_in_plain_words() {
        let (_vault, history) = Vault::new("answers");
        let branch = history.branch().unwrap();
        for (status, says) in [
            (404, "renamed or deleted"),
            (403, "Contents set to read and write"),
            (500, "a problem of its own"),
        ] {
            let url = serve(move |_| (status, "text/plain", Vec::new()));
            for err in [
                history.knock(&url, None).unwrap_err(),
                history.send(&url, None, &branch, &branch).unwrap_err(),
            ] {
                assert!(err.to_string().contains(says), "{status}: {err}");
            }
        }
        // Nobody listens there.
        let free = TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}/ada/notes.git", free.local_addr().unwrap());
        drop(free);
        let err = history.knock(&url, None).unwrap_err().to_string();
        assert!(err.starts_with("Could not reach 127.0.0.1"), "{err}");
    }

    #[test]
    fn a_file_the_server_does_not_take_is_named() {
        let (_vault, history) = Vault::new("large");
        let branch = history.branch().unwrap();
        let url = serve(|request| {
            if request.starts_with("GET") {
                let service = pkt(b"# service=git-receive-pack\n");
                let empty = pkt(b"0000000000000000000000000000000000000000 capabilities^{}\0report-status side-band-64k\n");
                let body = [&service[..], b"0000", &empty, b"0000"].concat();
                return (200, "application/x-git-receive-pack-advertisement", body);
            }
            let unpacked = pkt(b"unpack ok\n");
            let refused = pkt(b"ng refs/heads/main pre-receive hook declined\n");
            let report = [b"\x01", &unpacked[..], &refused, b"0000"].concat();
            // What a server prints comes in pieces of any size.
            let body = [
                pkt(b"\x02error: See https://gh.io/lfs for more information.\nerror: File big.mov is 1"),
                pkt(b"\x0223.45 MB; this exceeds GitHub's file size limit of 100.00 MB\n"),
                pkt(&report),
                b"0000".to_vec(),
            ]
            .concat();
            (200, "application/x-git-receive-pack-result", body)
        });
        let err = history.send(&url, None, &branch, "main").unwrap_err();
        assert!(err.to_string().starts_with("big.mov is 123.45 MB"), "{err}");
    }

    #[test]
    fn a_push_with_nothing_new_writes_nothing_into_the_backup() {
        let (vault, history) = Vault::new("nothing-new");
        let backup = vault.0.join("backup.git");
        git2::Repository::init_bare(&backup).unwrap();
        let url = backup.to_string_lossy().into_owned();
        let packs = || std::fs::read_dir(backup.join("objects/pack")).map_or(0, Iterator::count);
        let sent = history.push(&url).unwrap();
        let held = packs();
        assert!(sent.is_some());
        for _ in 0..3 {
            assert_eq!(history.push(&url).unwrap(), sent);
        }
        assert_eq!(packs(), held);
    }

    #[test]
    fn judges_backup_age_and_failures() {
        let now = 10 * DAY;
        let judge =
            |remote, last, failures| BackupStatus::judge(remote, last, failures, None, now).state;
        assert_eq!(judge(false, None, 0), BackupState::Off);
        assert_eq!(judge(true, Some(now - 1000), 0), BackupState::Ok);
        assert_eq!(judge(true, Some(now - 2 * DAY), 0), BackupState::Stale);
        assert_eq!(judge(true, Some(now - 4 * DAY), 0), BackupState::Failing);
        assert_eq!(judge(true, Some(now - 1000), 3), BackupState::Failing);
        assert_eq!(judge(true, None, 0), BackupState::Stale);
    }
}
