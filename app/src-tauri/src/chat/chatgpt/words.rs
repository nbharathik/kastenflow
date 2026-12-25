//! What ChatGPT's refusals mean, in words for the person: the codes of a
//! plan that is used up or not eligible, a sign-in that no longer holds, a
//! feature this route leaves out. What was said by the server goes behind
//! them, as with every other provider (errors::Told).

use super::hold::Denied;
use crate::chat::errors::{FailKind, Told, codes, comes_back, told_http};

/// Where the person sees and sets how much of their plan apps may use.
pub const USAGE_PAGE: &str = "ChatGPT, Settings, Usage";
const SIGN_IN_AGAIN: &str = "Sign in with ChatGPT again in Settings, AI providers.";

/// What a code means, when it is one ChatGPT documents; `body` may say when a
/// limit resets.
fn explain(code: &str, body: &str) -> Option<String> {
    Some(match code {
        "subscription_sharing_usage_limit_exceeded"
        | "usage_limit_reached"
        | "insufficient_quota" => format!(
            "Your ChatGPT plan is used up for now.{} You can see it in {USAGE_PAGE}.",
            comes_back(body)
        ),
        "subscription_sharing_user_not_eligible" | "usage_not_included" => {
            "Your ChatGPT plan cannot be used here: this account or workspace is not eligible. Choose another provider."
                .to_owned()
        }
        "subscription_sharing_usage_unavailable" | "subscription_sharing_user_unavailable" => {
            "ChatGPT cannot check your plan's usage right now. Try again in a moment.".to_owned()
        }
        "subscription_sharing_unsupported_capability" => {
            "ChatGPT does not support something this request uses. Choose another model.".to_owned()
        }
        "subscription_sharing_route_not_supported" => {
            "ChatGPT does not allow this kind of request with a sign-in. Choose another provider."
                .to_owned()
        }
        "subscription_sharing_invalid_user"
        | "chatpass_v2_scope_not_authorized"
        | "chatpass_v2_invalid_authorization_context" => SIGN_IN_AGAIN.to_owned(),
        _ => return None,
    })
}

/// A request ChatGPT refused with `status` and `body`, with what to do.
pub fn refused(provider: &str, model: Option<&str>, status: u16, body: &str) -> Told {
    let mut told = told_http(provider, model, status, body);
    if let Some(words) = codes(body).iter().find_map(|code| explain(code, body)) {
        told.message = words;
    } else if status == 401 {
        told.message = SIGN_IN_AGAIN.to_owned();
    } else if status == 403 && told.message.starts_with(&format!("The key for {provider}")) {
        // There is no key to check: the sign-in may no longer do.
        told.message = format!("ChatGPT refused this request. {SIGN_IN_AGAIN}");
    }
    by_plan(told)
}

/// What the server said when a stream failed: `code` and `message` from its
/// error event. It is the technical text; `stream_told` has the plain words.
pub fn stream_failure(code: &str, message: &str) -> String {
    let message = message.trim().trim_end_matches('.');
    match (message.is_empty(), code.is_empty()) {
        (false, false) => format!("{message} ({code})"),
        (false, true) => message.to_owned(),
        (true, false) => code.to_owned(),
        (true, true) => "the stream failed".to_owned(),
    }
}

/// A stream that failed with `code`, a failure of this kind.
pub fn stream_told(kind: FailKind, provider: &str, model: &str, code: &str, why: &str) -> Told {
    let mut told = Told::of(kind, provider, Some(model), why);
    if let Some(words) = explain(code, "") {
        told.message = words;
    } else if kind == FailKind::Permission {
        told.message = SIGN_IN_AGAIN.to_owned();
    }
    by_plan(told)
}

/// There is no key here: it is the plan that has a model or not.
fn by_plan(mut told: Told) -> Told {
    told.message = told.message.replace("your key may", "your plan may");
    told
}

/// Why there was no token to ask with. What the sign-in server answered goes
/// behind plain words; the rest is said in plain words already.
pub fn denied(denied: &Denied) -> Told {
    let message = &denied.message;
    if message.starts_with("ChatGPT answered ") {
        return Told::new(
            denied.kind,
            "ChatGPT could not renew your sign-in just now. Try again in a moment.",
            message,
        );
    }
    if message.starts_with("ChatGPT no longer accepts this sign-in") {
        return Told::new(
            denied.kind,
            format!("ChatGPT no longer accepts this sign-in. {SIGN_IN_AGAIN}"),
            message,
        );
    }
    Told::new(denied.kind, message.as_str(), "")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn told(status: u16, body: &str) -> Told {
        refused("ChatGPT", Some("gpt-x"), status, body)
    }

    #[test]
    fn a_plan_that_is_used_up_or_not_eligible_says_so() {
        // With an `error` around the fields, or without.
        for limit in [
            r#"{"error":{"code":"subscription_sharing_usage_limit_exceeded","message":"Limit."}}"#,
            r#"{"code":"subscription_sharing_usage_limit_exceeded","message":"Limit."}"#,
        ] {
            let told = told(429, limit);
            assert_eq!(
                told.message,
                "Your ChatGPT plan is used up for now. You can see it in ChatGPT, Settings, Usage."
            );
            assert_eq!(told.kind, FailKind::Credit);
            assert_eq!(
                told.detail.as_deref(),
                Some("HTTP 429: Limit (subscription_sharing_usage_limit_exceeded)")
            );
        }
        let eligible = r#"{"error":{"code":"subscription_sharing_user_not_eligible"}}"#;
        assert!(told(403, eligible).message.contains("not eligible"));
        for code in [
            "subscription_sharing_invalid_user",
            "chatpass_v2_scope_not_authorized",
        ] {
            let body = format!(r#"{{"error":{{"code":"{code}"}}}}"#);
            assert_eq!(told(401, &body).message, SIGN_IN_AGAIN, "{code}");
        }
    }

    #[test]
    fn other_refusals_are_plain_and_keep_the_servers_words_behind() {
        for (status, body, message, detail) in [
            (401, "", SIGN_IN_AGAIN, "HTTP 401"),
            (
                403,
                "",
                "ChatGPT refused this request. Sign in with ChatGPT again in Settings, AI providers.",
                "HTTP 403",
            ),
            (
                503,
                r#"{"error":{"message":"Overloaded"}}"#,
                "ChatGPT is busy. Try again in a moment.",
                "HTTP 503: Overloaded",
            ),
            (
                400,
                r#"{"error":{"message":"Unknown model."}}"#,
                "ChatGPT does not have the model “gpt-x”, or your plan may not use it. Choose another model.",
                "HTTP 400: Unknown model",
            ),
        ] {
            let told = told(status, body);
            assert_eq!(told.message, message);
            assert_eq!(told.detail.as_deref(), Some(detail));
        }
    }

    #[test]
    fn a_failed_stream_names_its_cause_behind_plain_words() {
        assert_eq!(
            stream_failure("server_error", "Oops."),
            "Oops (server_error)"
        );
        assert_eq!(stream_failure("", "Oops"), "Oops");
        assert_eq!(stream_failure("rate_limited", ""), "rate_limited");
        assert_eq!(stream_failure("", ""), "the stream failed");
        let told = stream_told(
            FailKind::Credit,
            "ChatGPT",
            "gpt-x",
            "usage_limit_reached",
            "x (usage_limit_reached)",
        );
        assert!(told.message.contains(USAGE_PAGE), "{}", told.message);
        assert_eq!(told.detail.as_deref(), Some("x (usage_limit_reached)"));
    }

    #[test]
    fn what_the_sign_in_server_answered_goes_behind_plain_words() {
        let mut refusal = Denied::again();
        refusal.message =
            "ChatGPT no longer accepts this sign-in (invalid_grant). Sign in again".to_owned();
        let told = denied(&refusal);
        assert!(!told.message.contains("invalid_grant"), "{}", told.message);
        assert!(told.detail.unwrap().contains("invalid_grant"));
        let first = denied(&Denied::first());
        assert!(first.message.starts_with("Sign in with ChatGPT first"));
        assert_eq!(first.detail, None);
    }
}
