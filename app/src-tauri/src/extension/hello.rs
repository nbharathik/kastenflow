//! How KastenFlow shows a paired extension that it is the one it was paired
//! with, before the extension sends its token or a clip. The extension sends a
//! fresh random number and nothing else; the answer is an HMAC-SHA-256 over the
//! number and the port, keyed with the hash of the token, which both sides have.
//! The answer gives away neither the token nor its hash.

use hyper::StatusCode;
use serde::Deserialize;
use serde_json::json;
use sha2::{Digest, Sha256};

use super::api::{Reply, bad, strict};
use super::shared::{Shared, held};

/// The bytes SHA-256 works on at once: a key is filled up to this many.
const BLOCK: usize = 64;
/// The number asked with: 32 bytes in lower-case hex.
const NONCE: usize = 64;

/// HMAC-SHA-256 (RFC 2104), in hex.
pub(super) fn hmac(key: &[u8], message: &[u8]) -> String {
    let mut block = [0u8; BLOCK];
    if key.len() > BLOCK {
        block[..32].copy_from_slice(&Sha256::digest(key));
    } else {
        block[..key.len()].copy_from_slice(key);
    }
    let inner = Sha256::new()
        .chain_update(block.map(|b| b ^ 0x36))
        .chain_update(message)
        .finalize();
    let outer = Sha256::new()
        .chain_update(block.map(|b| b ^ 0x5c))
        .chain_update(inner)
        .finalize();
    format!("{outer:x}")
}

/// The answer to `nonce`. `host` is this address and port, so the answer is of
/// no use for a program that listens on another one.
pub(super) fn proof(token_hash: &str, host: &str, nonce: &str) -> String {
    hmac(
        token_hash.as_bytes(),
        format!("kastenflow-hello-1 {host} {nonce}").as_bytes(),
    )
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct HelloBody {
    nonce: String,
}

/// Answers the extension at `origin`, if one is paired from there.
pub(super) fn hello(shared: &Shared, origin: &str, host: &str, body: &[u8]) -> Reply {
    let HelloBody { nonce } = match strict(body) {
        Ok(request) => request,
        Err(reply) => return reply,
    };
    let fine = nonce.len() == NONCE
        && nonce
            .bytes()
            .all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'));
    if !fine {
        return bad("A hello comes with 32 random bytes in hex");
    }
    match held(&shared.store).paired_from(origin) {
        Some(paired) => Reply::ok(json!({ "proof": proof(&paired.token_hash, host, &nonce) })),
        None => Reply::no(
            StatusCode::UNAUTHORIZED,
            "This extension is not paired, or its pairing was revoked. Pair it again in KastenFlow's Settings",
        ),
    }
}
