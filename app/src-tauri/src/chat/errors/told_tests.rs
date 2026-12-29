//! What each failure is told as: a kind, plain words, and the technical text
//! apart from them, without a key.

use jiff::Timestamp;
use jiff::tz::TimeZone;

use super::told::{comes_back_at, scrub, told_unreached};
use super::*;

/// Words that belong in the detail.
fn plain(message: &str) {
    let low = message.to_lowercase();
    assert!(!low.contains(|c: char| c.is_ascii_digit()), "{message}");
    for word in ["status", "http", "base url", "error sending", "://", "_"] {
        assert!(!low.contains(word), "{word}: {message}");
    }
    let sentences = message.matches(". ").count() + 1;
    assert!(message.ends_with('.') && sentences <= 3, "{message}");
}

#[test]
fn a_refusal_is_told_in_plain_words_with_the_status_and_the_servers_words_apart() {
    use FailKind::*;
    let cases = [
        (
            401,
            r#"{"error":{"message":"bad"}}"#,
            Permission,
            "was not accepted",
        ),
        (
            403,
            r#"{"error":{"code":"unsupported_country_region_territory","message":"bad"}}"#,
            Permission,
            "from where you are",
        ),
        (
            403,
            r#"{"error":{"type":"permission_error","message":"bad"}}"#,
            Permission,
            "may not be used for this",
        ),
        (
            404,
            r#"{"error":{"message":"bad model"}}"#,
            ModelUnavailable,
            "does not have the model “m”",
        ),
        (
            404,
            "bad",
            ModelUnavailable,
            "Nothing answers at the address",
        ),
        (
            402,
            r#"{"error":{"message":"bad"}}"#,
            Credit,
            "Your credit with",
        ),
        (
            400,
            r#"{"error":{"type":"invalid_request_error","message":"bad: Your credit balance is too low to access the API"}}"#,
            Credit,
            "Your credit with",
        ),
        (
            429,
            r#"{"error":{"code":"insufficient_quota","message":"bad"}}"#,
            Credit,
            "Your credit with",
        ),
        (
            429,
            r#"{"error":{"type":"usage_limit_reached","message":"bad"}}"#,
            Credit,
            "used up for now",
        ),
        (
            429,
            r#"{"error":{"message":"bad"}}"#,
            RateLimited,
            "too many requests",
        ),
        (
            413,
            r#"{"error":{"message":"bad"}}"#,
            TooLong,
            "longer than the model",
        ),
        (504, "bad", Connection, "did not answer in time"),
        (
            500,
            r#"{"error":{"type":"api_error","message":"bad"}}"#,
            Connection,
            "is busy",
        ),
        (
            500,
            r#"{"error":{"type":"api_error","message":"bad: model requires more system memory (9.1 GiB) than is available"}}"#,
            ModelUnavailable,
            "smaller model",
        ),
        // Ollama calls every error an api_error: a wrong request is not a busy server.
        (
            400,
            r#"{"error":{"type":"api_error","message":"bad"}}"#,
            Other,
            "could not take this request",
        ),
    ];
    for (status, body, kind, words) in cases {
        let told = told_http("Home", Some("m"), status, body);
        assert_eq!(told.kind, kind, "{status} {body}");
        assert!(told.message.contains(words), "{status}: {}", told.message);
        plain(&told.message);
        let detail = told.detail.unwrap();
        assert!(
            detail.contains(&status.to_string()) && detail.contains("bad"),
            "{detail}"
        );
        if kind == Credit || kind == Other || words == "smaller model" {
            assert!(!passes(status, body), "{status} {body}");
        }
    }
}

#[test]
fn a_request_without_an_answer_is_told_by_what_was_in_the_way() {
    use FailKind::*;
    let official = "https://api.openai.com/v1/chat/completions";
    let own = "https://llm.example/v1/chat/completions";
    let cases = [
        (
            official,
            "dns error: failed to lookup address information",
            Offline,
            "The question is kept",
        ),
        (
            own,
            "dns error: failed to lookup address information",
            Offline,
            "or the address of Home is wrong",
        ),
        (
            own,
            "tcp connect error: Network is unreachable (os error 101)",
            Offline,
            "The question is kept",
        ),
        (
            "http://localhost:11434/v1",
            "tcp connect error: Connection refused (os error 111)",
            NotRunning,
            "Ollama is not running",
        ),
        (
            "http://127.0.0.1:1234/v1",
            "tcp connect error: refused it. (os error 10061)",
            NotRunning,
            "LM Studio is not running",
        ),
        (
            "http://localhost:8000/v1",
            "tcp connect error: Connection refused",
            NotRunning,
            "Home is not running",
        ),
        (
            own,
            "tcp connect error: Connection refused",
            Connection,
            "Nothing answers at the address",
        ),
        (
            own,
            "invalid peer certificate: UnknownIssuer",
            Connection,
            "A secure connection",
        ),
        (
            own,
            "operation timed out",
            Connection,
            "did not answer in time",
        ),
        (
            "http://localhost:8000/v1",
            "connection closed before message completed",
            Connection,
            "was lost",
        ),
        // The words of the address say nothing about what went wrong.
        (
            "https://tls-dns.example/v1",
            "error sending request for url (https://tls-dns.example/v1): connection reset",
            Connection,
            "was lost",
        ),
    ];
    for (url, why, kind, words) in cases {
        let told = told_unreached("Home", url, why);
        assert_eq!(told.kind, kind, "{url} {why}");
        assert!(told.message.contains(words), "{why}: {}", told.message);
        plain(&told.message);
        let detail = told.detail.unwrap();
        assert!(detail.ends_with(url), "{detail}");
    }
    let offline = told_unreached("Home", official, "dns error").message;
    assert_eq!(
        outside_a_chat(&offline),
        "You seem to be offline. Try again when you are back."
    );
}

#[test]
fn a_key_never_gets_into_the_detail() {
    let secret = "SECRET0123456789";
    let url = format!("https://me:{secret}@llm.example/v1/chat?key={secret}#{secret}");
    let why = format!("error sending request for url ({url}): reset by {url}");
    let told = told_unreached("Home", &url, &why);
    let detail = told.detail.unwrap();
    assert!(!detail.contains(secret), "{detail}");
    assert!(detail.ends_with("https://llm.example/v1/chat"), "{detail}");

    let body = format!(
        r#"{{"error":{{"message":"Wrong key sk-{secret}, sent as Bearer {secret} to {url}. Mine is {secret}"}}}}"#
    );
    let told = told_http("Home", None, 401, &body)
        .asked_at(&url)
        .hiding(&[secret, ""]);
    let detail = told.detail.unwrap();
    assert!(!detail.contains(secret), "{detail}");
    assert!(
        detail.contains("Wrong key sk-…, sent as Bearer …"),
        "{detail}"
    );
    let words = "A plain sentence.\nWith two lines, task-based and risk-free.";
    assert_eq!(scrub(words), words);
}

#[test]
fn a_plan_that_is_used_up_says_when_it_comes_back() {
    let now: Timestamp = "2026-03-02T10:00:00Z".parse().unwrap();
    let back = |body: &str| comes_back_at(body, now, &TimeZone::UTC);
    assert_eq!(
        back(r#"{"error":{"type":"usage_limit_reached","resets_in_seconds":5400}}"#).as_deref(),
        Some(" It comes back at 11:30.")
    );
    let later = now.as_second() + 3 * 86_400;
    assert_eq!(
        back(&format!(r#"{{"resets_at":{later}}}"#)).as_deref(),
        Some(" It comes back on 5 March at 10:00.")
    );
    assert_eq!(back(r#"{"error":{"resets_at":5}}"#), None);
    assert_eq!(back("{}"), None);
}
