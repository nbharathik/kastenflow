use super::*;

#[test]
fn a_footnote_gets_a_free_name_everywhere_it_is_written() {
    let above = "Claim A.[^1] And.[^Note]\n\n[^1]: Source A\n[^3]: Three\n";
    let text = "Claim B.[^1] `[^1]` more[^note][^2]\n\n- [x] in a list[^1]\n\n```\n[^1]\n```\n\n[^1]: Source B[^2]\n\n    [^1] again\n[^2]: Two\n[^note]: N\n";
    let (out, told) = kept_apart(text, above);
    assert_eq!(
        out,
        "Claim B.[^4] `[^1]` more[^note-2][^2]\n\n- [x] in a list[^4]\n\n```\n[^1]\n```\n\n[^4]: Source B[^2]\n\n    [^4] again\n[^2]: Two\n[^note-2]: N\n"
    );
    let told: Vec<(&str, &str)> = told.iter().map(|(a, b)| (&**a, &**b)).collect();
    assert_eq!(told, [("1", "4"), ("note", "note-2")]);
    // A mark without a source does not find the other page's.
    assert_eq!(kept_apart("Hm.[^3]\n", above).0, "Hm.[^4]\n");
}

#[test]
fn a_link_definition_is_renamed_only_when_it_leads_elsewhere() {
    let above = "See [docs].\n\n[docs]: https://a.example\n[same]: https://s.example\n";
    let text = "See [docs], [the Docs][Docs], [docs][], [docs](https://x.example/[docs]), [[docs]] and [same].\n\n- [ ] [docs]\n\n[docs]: https://b.example\n  \"Title\"\n[same]:  https://s.example\n";
    let (out, told) = kept_apart(text, above);
    assert_eq!(
        out,
        "See [docs][docs-2], [the Docs][docs-2], [docs][docs-2], [docs](https://x.example/[docs]), [[docs]] and [same].\n\n- [ ] [docs][docs-2]\n\n[docs-2]: https://b.example\n  \"Title\"\n[same]:  https://s.example\n"
    );
    assert!(told.is_empty());
    // Nothing is touched when nothing meets.
    assert_eq!(kept_apart("[a] [^1]\n", "plain\n").0, "[a] [^1]\n");
}

#[test]
fn definitions_go_along_with_their_marks() {
    let body = "One[^a] [x] both[^b]\n\nTwo[^b]\n\n[^a]: A, see[^c]\n[^b]: B\n[^c]: C\n[^d]: nobody's\n\n[x]: https://x.example\n";
    let cut = body.find("Two").unwrap();
    let piece = |range| vec![range];
    let found = along(body, &[piece(0..cut), piece(cut..body.len())]);
    assert_eq!(
        found.come,
        [
            "[^a]: A, see[^c]\n[^b]: B\n[^c]: C\n\n[x]: https://x.example\n",
            ""
        ]
    );
    let gone: Vec<&str> = found.gone.iter().map(|r| &body[r.clone()]).collect();
    assert_eq!(
        gone,
        [
            "[^a]: A, see[^c]\n",
            "[^c]: C\n",
            "[x]: https://x.example\n"
        ]
    );
}
