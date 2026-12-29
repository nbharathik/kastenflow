//! What went wrong between this computer and a backup, as a sentence that
//! says what to do. Git's library answers in its own words ("unexpected http
//! status code: 404") and a server in others still; a person reads these
//! instead. Words not known here are passed on after a plain beginning, so
//! nothing is hidden. Nothing here tries again, forces or changes anything.

use git2::{ErrorClass, ErrorCode};

use super::auth::{NO_TOKEN, REFUSED_TOKEN};
use super::push::BEHIND;
use crate::error::Error;

/// Where a backup is: on a server, or in a folder.
#[derive(Debug, PartialEq, Eq)]
enum Place<'a> {
    Server(&'a str),
    Folder(&'a str),
}

/// The host of `[user@]host[:port]`.
fn host(authority: &str) -> &str {
    let host = authority.rsplit('@').next().unwrap_or(authority);
    match host.rsplit_once(':') {
        Some((name, port)) if port.bytes().all(|b| b.is_ascii_digit()) => name,
        _ => host,
    }
}

fn place(url: &str) -> Place<'_> {
    if let Some((_, rest)) = url.split_once("://") {
        return Place::Server(host(rest.split('/').next().unwrap_or(rest)));
    }
    let bytes = url.as_bytes();
    let drive = bytes.len() > 2 && bytes[1] == b':' && matches!(bytes[2], b'\\' | b'/');
    match url.split_once(':') {
        Some((before, _)) if !drive && !before.contains('/') => Place::Server(host(before)),
        _ => Place::Folder(url),
    }
}

/// A server as people call it.
fn name(host: &str) -> &str {
    if host.eq_ignore_ascii_case("github.com") {
        "GitHub"
    } else {
        host
    }
}

/// The number in "... status code: 404".
fn status_code(text: &str) -> Option<u16> {
    let (_, after) = text.split_once("status code: ")?;
    let digits: String = after.chars().take_while(char::is_ascii_digit).collect();
    digits.parse().ok()
}

/// `err`, met on the way to the backup at `url`, as an error that says what
/// to do about it.
pub(super) fn said(err: &git2::Error, url: &str) -> Error {
    Error::Backup(match place(url) {
        Place::Server(host) => from_server(err, name(host)),
        Place::Folder(folder) => from_folder(err, folder),
    })
}

/// Whether `err` says that the server could not be reached, as without the
/// internet: nothing is wrong then, and a later try does it.
pub(crate) fn unreachable(err: &Error) -> bool {
    matches!(err, Error::Backup(why) if why.starts_with("Could not reach "))
}

fn signed_out(server: &str) -> String {
    format!(
        "{server} no longer takes the sign-in saved on this computer. Sign in again, or paste a new token, in Settings, Backup and sync."
    )
}

fn not_found(server: &str) -> String {
    format!(
        "{server} shows no such repository to this sign-in. It may have been renamed or deleted, or the token may not cover it. Choose it again, or sign in again, in Settings, Backup and sync."
    )
}

fn from_server(err: &git2::Error, server: &str) -> String {
    let text = err.message().trim();
    let low = text.to_lowercase();
    let has = |words: &[&str]| words.iter().any(|word| low.contains(word));
    let ssh = err.class() == ErrorClass::Ssh;
    if text.contains(REFUSED_TOKEN) {
        return signed_out(server);
    }
    if text.contains(NO_TOKEN) || has(&["failed to acquire username/password"]) {
        return format!(
            "Nobody is signed in to {server} on this computer. Sign in, or paste a token, in Settings, Backup and sync."
        );
    }
    if ssh && has(&["hostkey", "host key"]) {
        return format!(
            "This computer does not know the SSH key of {server}, so nothing was sent. Connect to it once with ssh in a terminal and check the key, or use its https:// address with a token."
        );
    }
    if err.code() == ErrorCode::Certificate || has(&["certificate", "x509"]) {
        return format!(
            "{server} could not prove who it is (its certificate is not valid), so nothing was sent. Check the date and time on this computer, and whether this network wants you to sign in to it first."
        );
    }
    if let Some(status) = status_code(&low) {
        return from_status(status, server);
    }
    if has(&[
        "repository not found",
        "does not appear to be a git repository",
    ]) {
        return not_found(server);
    }
    if ssh || has(&["ssh"]) {
        return format!(
            "{server} did not take an SSH key from this computer. Add your key to the SSH agent (ssh-add) and to your account there, or use the https:// address with a token."
        );
    }
    if has(&["proxy"]) && has(&["authentication"]) {
        return from_status(407, server);
    }
    if err.code() == ErrorCode::Auth || has(&["authentication"]) {
        return format!(
            "{server} did not take the sign-in that git has for it on this computer. Sign in, or paste a token, in Settings, Backup and sync."
        );
    }
    if has(&[
        "resolve",
        "connect",
        "timed out",
        "timeout",
        "unreachable",
        "socket",
        "send request",
        "receive response",
        "sending data",
        "receiving data",
        "early eof",
        "syscall failure",
        "could not read refs",
        "could not read from remote",
        "could not read report",
    ]) {
        return format!("Could not reach {server}. Check the internet connection, then try again.");
    }
    format!("The backup did not get through to {server}. Git said: {text}")
}

fn from_status(status: u16, server: &str) -> String {
    match status {
        401 => signed_out(server),
        403 => format!(
            "{server} did not let this sign-in use the repository. A token needs access to it, with Contents set to read and write. Sign in again, or paste a new token, in Settings, Backup and sync."
        ),
        404 | 410 => not_found(server),
        407 => format!(
            "The network's proxy wants a sign-in before {server} can be reached. Ask whoever runs this network, or try another one."
        ),
        413 => format!(
            "{server} does not take this much at once. Ask whoever runs it to allow more, or keep backup files in a folder instead, in Settings, Backup and sync."
        ),
        429 => format!("{server} asks KastenFlow to slow down. Try again in a few minutes."),
        500.. => {
            format!("{server} has a problem of its own (it answered {status}). Try again later.")
        }
        _ => {
            format!("{server} gave an answer KastenFlow does not know ({status}). Try again later.")
        }
    }
}

fn from_folder(err: &git2::Error, folder: &str) -> String {
    let text = err.message().trim();
    let low = text.to_lowercase();
    let has = |words: &[&str]| words.iter().any(|word| low.contains(word));
    if has(&["no space left", "disk full", "not enough space"]) {
        return "The disk with the backup is full, so nothing was backed up. Make room on it, then try again.".to_owned();
    }
    if has(&["permission denied", "read-only", "access is denied"]) {
        return format!(
            "KastenFlow may not write to the backup at {folder}. Allow it for that folder, or choose another place in Settings, Backup and sync."
        );
    }
    if err.code() == ErrorCode::NotFound
        || has(&[
            "could not find repository",
            "failed to resolve path",
            // What git says to a path where nothing is.
            "unsupported url protocol",
        ])
    {
        return format!(
            "There is no backup at {folder} now. If it is on a disk of its own, connect the disk and try again, or choose another place in Settings, Backup and sync."
        );
    }
    format!("The backup at {folder} could not be used. Git said: {text}")
}

/// Whether the server turned a push down because the branch there moved on.
fn moved_on(why: &str) -> bool {
    ["fast-forward", "fetch first", "but expected"]
        .iter()
        .any(|word| why.contains(word))
}

/// The file and its size in GitHub's "File big.bin is 123.45 MB; this
/// exceeds GitHub's file size limit of 100.00 MB".
fn too_large(told: &str) -> Option<(&str, &str)> {
    told.lines().find_map(|line| {
        let (_, rest) = line.split_once("File ")?;
        let (file, _) = rest.split_once("; this exceeds")?;
        file.rsplit_once(" is ")
    })
}

/// The first thing a server's list of unmet rules names ("- Push cannot
/// contain secrets"); its headings are in capitals.
fn unmet_rule(told: &str) -> Option<&str> {
    told.lines()
        .filter_map(|line| line.trim().strip_prefix("- "))
        .map(|rule| rule.trim().trim_end_matches('.'))
        .find(|rule| rule.chars().any(char::is_lowercase))
}

/// The error for a push the server at `url` turned down: `why` is its answer
/// for the branch, `told` what it printed meanwhile. Nothing was changed there.
pub(super) fn refused(why: &str, told: &str, url: &str) -> Error {
    let server = match place(url) {
        Place::Server(host) => name(host),
        Place::Folder(folder) => folder,
    };
    let all = format!("{why}\n{told}");
    if moved_on(why) {
        return Error::Backup(BEHIND.to_owned());
    }
    if let Some((file, size)) = too_large(told) {
        return Error::Backup(format!(
            "{file} is {size}, and {server} takes no file over 100 MB. It is in this vault's history already, so this history cannot go there: use another Git host, or keep backup files in a folder, in Settings, Backup and sync."
        ));
    }
    if all.contains("maximum allowed size") || all.contains("maximum pack size") {
        return Error::Backup(format!(
            "This is more than {server} takes in one push. Keep backup files in a folder instead, in Settings, Backup and sync."
        ));
    }
    if ["protected branch", "rule violations", "GH006", "GH013"]
        .iter()
        .any(|word| all.contains(word))
    {
        let rule = unmet_rule(told).map_or(String::new(), |rule| format!(" ({rule})"));
        return Error::Backup(format!(
            "The rules of the repository did not let this in{rule}. Look at them on {server}, in the repository's settings."
        ));
    }
    let more = reason(told).map_or(String::new(), |line| format!(": {line}"));
    Error::Backup(format!("{server} did not take the backup ({why}){more}"))
}

/// Why, in what a server printed: its first error, else its last words that
/// are no progress ("Resolving deltas: 50%").
fn reason(told: &str) -> Option<&str> {
    let lines = || {
        told.lines()
            .map(str::trim)
            .filter(|line| !line.is_empty() && !line.contains('%'))
    };
    lines()
        .find_map(|line| line.strip_prefix("error:").or(line.strip_prefix("fatal:")))
        .or_else(|| lines().next_back())
        .map(str::trim)
}

#[cfg(test)]
mod tests {
    use super::*;

    const GITHUB: &str = "https://github.com/ada/notes.git";

    fn met(code: ErrorCode, class: ErrorClass, message: &str, url: &str) -> String {
        said(&git2::Error::new(code, class, message), url).to_string()
    }

    #[test]
    fn names_the_server_or_the_folder() {
        for (url, expected) in [
            (GITHUB, Place::Server("github.com")),
            (
                "https://git.example.com:8443/a/b",
                Place::Server("git.example.com"),
            ),
            (
                "ssh://git@git.example.com:2222/a.git",
                Place::Server("git.example.com"),
            ),
            ("git@github.com:ada/notes.git", Place::Server("github.com")),
            ("/srv/notes.git", Place::Folder("/srv/notes.git")),
            ("D:\\Backups\\n.git", Place::Folder("D:\\Backups\\n.git")),
            ("D:/Backups/n.git", Place::Folder("D:/Backups/n.git")),
        ] {
            assert_eq!(place(url), expected, "{url}");
        }
    }

    #[test]
    fn a_folder_that_is_not_there_is_said_to_be_gone() {
        let nothing = met(
            ErrorCode::GenericError,
            ErrorClass::Net,
            "unsupported URL protocol",
            "/srv/notes.git",
        );
        assert!(
            nothing.starts_with("There is no backup at /srv/notes.git"),
            "{nothing}"
        );
    }

    #[test]
    fn each_failure_is_a_sentence_that_says_what_to_do() {
        use ErrorClass::{Http, Net, None as Other, Os, Ssh, Ssl};
        use ErrorCode::{Auth, Certificate, GenericError as Any};
        for (code, class, message, says) in [
            (
                Any,
                Net,
                "failed to resolve address for github.com: Name or service not known",
                "Could not reach GitHub",
            ),
            (
                Any,
                Os,
                "failed to connect to github.com: Connection refused",
                "Could not reach GitHub",
            ),
            (
                Any,
                Net,
                "could not read from socket: timed out",
                "Could not reach GitHub",
            ),
            // How Windows says that there is no network.
            (
                Any,
                Os,
                "failed to send request: The server name or address could not be resolved",
                "Could not reach GitHub",
            ),
            (Auth, Other, REFUSED_TOKEN, "Sign in again"),
            (Any, Other, NO_TOKEN, "Nobody is signed in to GitHub"),
            (
                Any,
                Other,
                "failed to acquire username/password from local configuration",
                "Nobody is signed in to GitHub",
            ),
            (
                Any,
                Other,
                "authentication failed",
                "did not take the sign-in",
            ),
            (
                Auth,
                Http,
                "unexpected authentication failure",
                "did not take the sign-in",
            ),
            (
                Any,
                Http,
                "unexpected http status code: 404",
                "renamed or deleted",
            ),
            (
                Any,
                Http,
                "request failed with status code: 404",
                "renamed or deleted",
            ),
            (
                Any,
                Http,
                "unexpected http status code: 403",
                "Contents set to read and write",
            ),
            (
                Any,
                Http,
                "unexpected http status code: 503",
                "it answered 503",
            ),
            (
                Any,
                Http,
                "unexpected http status code: 413",
                "backup files in a folder",
            ),
            (
                Any,
                Ssh,
                "ERROR: Repository not found.",
                "renamed or deleted",
            ),
            (
                Any,
                Ssh,
                "error authenticating: no auth sock variable",
                "SSH agent",
            ),
            (
                Certificate,
                Ssh,
                "invalid or unknown remote ssh hostkey",
                "does not know the SSH key",
            ),
            (
                Certificate,
                Ssl,
                "the SSL certificate is invalid",
                "date and time",
            ),
        ] {
            let sentence = met(code, class, message, GITHUB);
            assert!(sentence.contains(says), "{message}: {sentence}");
            for raw in ["History:", "status code", "Git said"] {
                assert!(!sentence.contains(raw), "{message}: {sentence}");
            }
        }
    }

    #[test]
    fn words_not_known_here_are_passed_on() {
        let sentence = met(
            ErrorCode::GenericError,
            ErrorClass::Net,
            "server doesn't support atomic",
            "https://git.example.com/a.git",
        );
        assert_eq!(
            sentence,
            "The backup did not get through to git.example.com. Git said: server doesn't support atomic"
        );
    }

    #[test]
    fn a_backup_in_a_folder_asks_for_the_disk_or_for_room() {
        let folder = "/media/ada/disk/notes.git";
        let gone = met(
            ErrorCode::NotFound,
            ErrorClass::Os,
            "failed to resolve path '/media/ada/disk/notes.git': No such file or directory",
            folder,
        );
        assert!(gone.contains("connect the disk"), "{gone}");
        let full = met(
            ErrorCode::GenericError,
            ErrorClass::Os,
            "failed to write chunk: No space left on device",
            folder,
        );
        assert!(full.contains("Make room"), "{full}");
    }

    #[test]
    fn a_push_over_newer_changes_asks_to_get_them_first() {
        for why in [
            "non-fast-forward",
            "fetch first",
            "cannot lock ref 'refs/heads/main': is at 1a2b but expected 3c4d",
        ] {
            assert_eq!(refused(why, "", GITHUB).to_string(), BEHIND, "{why}");
        }
    }

    #[test]
    fn a_file_over_githubs_limit_is_named_with_a_way_on() {
        let told = "error: Trace: 1f2e\nerror: See https://gh.io/lfs for more information.\nerror: File assets/a file is long.mov is 123.45 MB; this exceeds GitHub's file size limit of 100.00 MB\nerror: GH001: Large files detected.\n";
        let sentence = refused("pre-receive hook declined", told, GITHUB).to_string();
        assert!(
            sentence.starts_with("assets/a file is long.mov is 123.45 MB"),
            "{sentence}"
        );
        assert!(sentence.contains("another Git host"), "{sentence}");
    }

    #[test]
    fn a_rule_of_the_repository_is_named() {
        let told = "error: GH013: Repository rule violations found for refs/heads/main.\n\n- GITHUB PUSH PROTECTION\n    - Push cannot contain secrets\n       locations:\n         - commit: 1f2e\n";
        let sentence = refused(
            "push declined due to repository rule violations",
            told,
            GITHUB,
        )
        .to_string();
        assert!(
            sentence.contains("(Push cannot contain secrets)"),
            "{sentence}"
        );
        let plain = refused("protected branch hook declined", "", GITHUB).to_string();
        assert!(plain.contains("rules of the repository"), "{plain}");
    }

    #[test]
    fn any_other_refusal_gives_the_servers_words() {
        let sentence = refused(
            "pre-receive hook declined",
            "Resolving deltas: 100% (2/2), done.\nerror: This project is archived\nSee the settings\n",
            "https://git.example.com/a.git",
        )
        .to_string();
        assert_eq!(
            sentence,
            "git.example.com did not take the backup (pre-receive hook declined): This project is archived"
        );
    }
}
