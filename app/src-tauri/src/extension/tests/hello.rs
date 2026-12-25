//! The hello: KastenFlow proves that it knows the pairing before the extension
//! sends its token. The extension's own tests hold the same example of a proof.

use super::super::hello::{hmac, proof};
use super::super::shared::held;
use super::super::store::hash;
use super::{Door, ORIGIN, OTHER, Req, Setup};

const NONCE: &str = "00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff";

fn ask(door: &Door, nonce: &str) -> Req {
    door.req("POST", "/v1/hello")
        .json(&format!(r#"{{"nonce":"{nonce}"}}"#))
}

#[test]
fn the_hmac_is_the_published_one() {
    // RFC 4231, test cases 1, 2, 3, 6 and 7.
    let cases: [(&[u8], &[u8], &str); 5] = [
        (
            &[0x0b; 20],
            b"Hi There",
            "b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7",
        ),
        (
            b"Jefe",
            b"what do ya want for nothing?",
            "5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843",
        ),
        (
            &[0xaa; 20],
            &[0xdd; 50],
            "773ea91e36800e46854db8ebd09181a72959098b3ef8c122d9635514ced565fe",
        ),
        (
            &[0xaa; 131],
            b"Test Using Larger Than Block-Size Key - Hash Key First",
            "60e431591ee0b67f0d8a26aacbf5b77f8e0bc6213728c5140546040f0ee37f54",
        ),
        (
            &[0xaa; 131],
            b"This is a test using a larger than block-size key and a larger than block-size data. The key needs to be hashed before being used by the HMAC algorithm.",
            "9b09ffa71b942fcb27635fbcd5b0e944bfdc63644f0713938a7f51535c3a35e2",
        ),
    ];
    for (key, message, expected) in cases {
        assert_eq!(hmac(key, message), expected);
    }
}

#[test]
fn the_proof_is_the_one_the_extension_works_out() {
    assert_eq!(
        proof(
            &hash("tok-43-characters-long-0123456789abcdefghi"),
            "127.0.0.1:7434",
            NONCE
        ),
        "a6561538e0062a435e866628d64aa342b05d1a09b276bb5bcf7062e2274180a2"
    );
}

#[test]
fn a_paired_extension_gets_the_proof_for_its_number_and_this_port() {
    let door = Door::new();
    let token = door.pair();
    let commits = door.commits();
    let reply = ask(&door, NONCE).send();
    assert_eq!(reply.status, 200, "{}", reply.body);
    let host = format!("127.0.0.1:{}", door.port);
    assert_eq!(reply.json()["proof"], proof(&hash(&token), &host, NONCE));
    assert!(!reply.body.contains(&token) && !reply.body.contains(&hash(&token)));
    assert!(!reply.has_cors());
    // Another number, another proof.
    let other = ask(&door, &NONCE.replace('0', "1")).send();
    assert_ne!(other.json()["proof"], reply.json()["proof"]);
    assert_eq!(door.commits(), commits);
}

#[test]
fn an_extension_that_is_not_paired_gets_no_proof_and_shuts_no_door() {
    let door = Door::with(Setup {
        failures: 1,
        ..Setup::default()
    });
    let token = door.pair();
    for _ in 0..3 {
        let reply = ask(&door, NONCE).origin(OTHER).send();
        assert_eq!(reply.status, 401);
        assert!(reply.json().get("proof").is_none());
    }
    assert_eq!(door.authed("GET", "/v1/targets", &token).send().status, 200);
    // A pairing that was revoked is not known any more.
    let id = held(&door.shared.store).infos()[0].id.clone();
    held(&door.shared.store).revoke(&id).unwrap();
    assert_eq!(ask(&door, NONCE).send().status, 401);
}

#[test]
fn a_hello_keeps_to_the_rules_of_the_door() {
    let door = Door::new();
    door.pair();
    for nonce in [
        "",
        "00",
        &NONCE[1..],
        &NONCE.to_uppercase(),
        &"g".repeat(64),
    ] {
        assert_eq!(ask(&door, nonce).send().status, 400, "{nonce:?}");
    }
    assert_eq!(door.req("GET", "/v1/hello").send().status, 405);
    for origin in ["https://example.com", "null"] {
        assert_eq!(ask(&door, NONCE).origin(origin).send().status, 403);
    }
    assert_eq!(ask(&door, NONCE).host("localhost").send().status, 403);
    assert_eq!(ask(&door, NONCE).origin(ORIGIN).send().status, 200);
}

#[test]
fn hellos_take_nothing_from_the_requests_and_have_a_limit_of_their_own() {
    let door = Door::with(Setup {
        requests: 3,
        ..Setup::default()
    });
    let token = door.pair();
    for _ in 0..6 {
        assert_eq!(ask(&door, NONCE).send().status, 200);
    }
    assert_eq!(ask(&door, NONCE).send().status, 429);
    assert_eq!(door.authed("GET", "/v1/targets", &token).send().status, 200);
}

#[test]
fn the_places_are_listed_for_the_post_a_browser_puts_an_origin_on() {
    let door = Door::new();
    let token = door.pair();
    let listed = door.authed("POST", "/v1/targets", &token).send();
    assert_eq!(listed.status, 200, "{}", listed.body);
    assert_eq!(
        listed.json(),
        door.authed("GET", "/v1/targets", &token).send().json()
    );
    assert_eq!(door.req("POST", "/v1/targets").send().status, 401);
    let bare = door.authed("POST", "/v1/targets", &token).no_origin();
    assert_eq!(bare.send().status, 403);
}
