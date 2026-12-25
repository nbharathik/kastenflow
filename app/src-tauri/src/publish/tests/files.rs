//! Which files make up an item, and that they are those of the preview.

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD;
use kasten_core::publish::{ItemPage, PublishSource, SourcePage};

use super::super::check::{
    Checked, can_be_recorded, check, picture_name, plain_path, same_as_vault,
};
use super::super::contract::{PublishSend, SiteFile};
use super::pictures::small_png;
use super::{SITE, page};

fn text(path: &str, text: impl Into<String>) -> SiteFile {
    SiteFile {
        path: path.into(),
        text: Some(text.into()),
        ..SiteFile::default()
    }
}

fn packed(path: &str, bytes: &[u8]) -> SiteFile {
    SiteFile {
        path: path.into(),
        base64: Some(STANDARD.encode(bytes)),
        ..SiteFile::default()
    }
}

/// An item of one page, `trip`, with these files beside it.
fn send(more: Vec<SiteFile>) -> PublishSend {
    let mut files = vec![text("trip/index.html", page("<p>Hello</p>"))];
    files.extend(more);
    PublishSend {
        title: "Trip".into(),
        slug: "trip".into(),
        pages: vec![ItemPage {
            path: "trip.md".into(),
            title: "Trip".into(),
            mark: "m".into(),
            ..ItemPage::default()
        }],
        files,
        ..PublishSend::default()
    }
}

fn go(send: &PublishSend) -> Result<Checked, String> {
    check(send, SITE, &|path| match path {
        "assets/view.png" => Ok(small_png(&[])),
        "assets/note.png" => Ok(b"# A note\n".to_vec()),
        _ => Err(format!("nothing at {path}")),
    })
}

#[test]
fn only_files_of_the_item_and_the_look_have_a_place() {
    assert!(go(&send(vec![])).is_ok());
    assert!(
        go(&send(vec![
            text("index.html", page("")),
            text("404.html", page("")),
            text("look/site.css", "p{color:red}"),
            packed("look/inter.woff2", b"wOF2..."),
        ]))
        .is_ok()
    );
    for path in [
        "other/index.html",
        "trip/../other/index.html",
        "/trip/index.html",
        "trip//index.html",
        "trip\\index.html",
        "trip/a/b/index.html",
        "trip/files/index.html",
        "trip/notes.html",
        "look/a/site.css",
        "look/index.html",
        ".nojekyll",
        ".kastenflow-site",
        ".github/workflows/a.txt",
        "CNAME",
        "robots.txt",
        "Trip/INDEX.html",
        "trip/index.html",
    ] {
        assert!(go(&send(vec![text(path, page(""))])).is_err(), "{path}");
    }
    for path in [
        "trip/files/0123456789abcdef.svg",
        "trip/files/Holiday in Rome.png",
        "trip/files/view.png",
    ] {
        assert!(
            go(&send(vec![packed(path, &small_png(&[]))])).is_err(),
            "{path}"
        );
    }
    assert!(plain_path("café/index.html") && !plain_path("a b/index.html"));
}

#[test]
fn a_picture_is_one_by_its_content_and_stands_on_a_page() {
    let at = |bytes: &[u8]| format!("trip/files/{}.png", picture_name(bytes));
    let (at, of_note) = (at(&small_png(&[])), at(b"# A note\n"));
    let at = at.as_str();
    let with = |path: &str, asset: Option<&str>, base64: Option<&[u8]>| {
        let mut send = send(vec![SiteFile {
            path: path.into(),
            asset: asset.map(str::to_owned),
            base64: base64.map(|b| STANDARD.encode(b)),
            text: None,
        }]);
        let name = path.rsplit('/').next().unwrap();
        send.files[0].text = Some(page(&format!("<img src=\"files/{name}\" alt=\"\">")));
        go(&send)
    };
    assert_eq!(
        with(at, Some("assets/view.png"), None).unwrap().files.len(),
        2
    );
    assert!(with(at, None, Some(&small_png(&[]))).is_ok());
    let why = with(&of_note, Some("assets/note.png"), None).unwrap_err();
    assert!(why.contains("assets/note.png"), "{why}");
    assert!(!why.contains("changed"), "{why}");
    // Another picture stands there now than the one that was looked at.
    let old = "trip/files/0123456789abcdef.png";
    let why = with(old, Some("assets/view.png"), None).unwrap_err();
    assert!(why.contains("changed since the preview"), "{why}");
    assert!(with(at, Some("private/a.md"), None).is_err());
    assert!(with(at, Some("assets/view.png"), Some(b"x")).is_err());
    assert!(with(at, None, Some(b"<svg/>")).is_err());
    let jpg = at.replace(".png", ".jpg");
    assert!(
        with(&jpg, Some("assets/view.png"), None)
            .unwrap_err()
            .contains("not what its name says")
    );
    // One that no page shows would go out unseen.
    let unseen = send(vec![packed(at, &small_png(&[]))]);
    assert!(go(&unseen).unwrap_err().contains("none of the pages"));
}

#[test]
fn a_style_sheet_loads_only_the_files_beside_it() {
    let css = |css: &str| go(&send(vec![text("look/site.css", css)]));
    assert!(
        css("@font-face{src:url(\"inter.woff2\") format(\"woff2\")} a::after{content:\"\\2197\"}")
            .is_ok()
    );
    for bad in [
        "@import 'https://example.com/a.css';",
        "@\\69mport 'a.css';",
        "a{background:url(https://example.com/a.png)}",
        "a{background:url(//example.com/a.png)}",
        "a{background:u\\72l(//example.com/a.png)}",
        "a{background:url(data:image/png;base64,AA)}",
        "a{background:url(../trip/files/a.png)}",
        "a{background:image-set('https://example.com/a.png' 1x)}",
        "a{background:url(inter.woff2",
    ] {
        assert!(css(bad).is_err(), "{bad}");
    }
    assert!(go(&send(vec![packed("look/inter.woff2", b"MZ")])).is_err());
}

#[test]
fn too_much_is_refused() {
    let big = "a".repeat(super::super::check::MOST_FILE);
    let why = go(&send(vec![text("look/a.txt", big + "a")])).unwrap_err();
    assert!(why.contains("10 MB"), "{why}");
}

#[test]
fn the_files_are_the_pages_that_were_agreed_to() {
    let mut more = send(vec![text("trip/secret/index.html", page(""))]);
    assert!(go(&more).is_err());
    more.pages.push(ItemPage {
        path: "secret.md".into(),
        slug: "secret".into(),
        ..ItemPage::default()
    });
    assert!(go(&more).is_ok());
    more.files.pop();
    assert!(go(&more).is_err());
}

#[test]
fn what_the_vault_could_not_remember_does_not_go_out() {
    let of = |slug: &str, pages: &[&str]| {
        let pages = pages.iter().map(|page| ItemPage {
            slug: (*page).into(),
            ..ItemPage::default()
        });
        can_be_recorded(&PublishSend {
            slug: slug.into(),
            pages: pages.collect(),
            ..PublishSend::default()
        })
    };
    assert_eq!(of("trip", &["", "day-one", "café"]), Ok(()));
    for slug in ["", "look", "Files", "a/b", "..", "a b", &"a".repeat(141)] {
        assert!(of(slug, &[""]).is_err(), "{slug}");
        assert!(of("trip", &["", slug]).is_err(), "{slug}");
    }
    for pages in [&[][..], &["day"], &["day", ""], &["", "day", "Day"]] {
        assert!(of("trip", pages).is_err(), "{pages:?}");
    }
}

#[test]
fn what_changed_since_the_preview_does_not_go_out() {
    let send = send(vec![]);
    let now = PublishSource {
        title: "Trip".into(),
        slug: "trip".into(),
        pages: vec![SourcePage {
            path: "trip.md".into(),
            title: "Trip".into(),
            mark: "m".into(),
            ..SourcePage::default()
        }],
        ..PublishSource::default()
    };
    assert_eq!(same_as_vault(&send, &now), Ok(()));
    let mut changed = now.clone();
    changed.pages[0].mark = "other".into();
    assert!(
        same_as_vault(&send, &changed)
            .unwrap_err()
            .contains("changed since the preview")
    );
    let mut more = now.clone();
    more.pages.push(SourcePage {
        path: "new.md".into(),
        slug: "new".into(),
        ..SourcePage::default()
    });
    assert!(same_as_vault(&send, &more).is_err());
    // One of them was locked meanwhile.
    let mut twice = send.clone();
    twice.pages.push(ItemPage {
        path: "locked.md".into(),
        slug: "locked".into(),
        ..ItemPage::default()
    });
    assert!(same_as_vault(&twice, &now).is_err());
    let mut elsewhere = now;
    elsewhere.slug = "trip-2".into();
    assert!(same_as_vault(&send, &elsewhere).is_err());
}
