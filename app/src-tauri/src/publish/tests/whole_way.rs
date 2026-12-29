//! From a note in a vault to the web, through changes, and back.

use std::path::PathBuf;
use std::sync::Arc;

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD;
use kasten_core::history::Actor;
use kasten_core::publish::{ItemPage, PublishAsk, PublishKind};
use kasten_core::{Instant, Kasten, NewNote};

use super::super::contract::{PublishSend, SiteFile, SiteSetup};
use super::super::{known, put, settle, site, still_there, take_back};
use super::fake::{Fake, Plan, TOKEN};
use super::page;
use super::pictures::small_png;
use crate::backup::contract::BackupError;
use crate::git_host::tests::mock::run;

/// A vault, a GitHub, and a site there; gone when the test ends.
struct Place {
    base: PathBuf,
    kasten: Arc<Kasten>,
    github: Fake,
}

impl Drop for Place {
    fn drop(&mut self) {
        // Only the test's own folder under the system temp folder.
        let _ = std::fs::remove_dir_all(&self.base);
    }
}

impl Place {
    fn new(name: &str) -> Place {
        let base =
            std::env::temp_dir().join(format!("kasten-publish-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&base);
        let kasten = Arc::new(Kasten::init(base.join("vault"), "Test").unwrap());
        let github = Fake::start(Plan::Pro);
        let setup = run(async {
            let known = known(&kasten).await?;
            let setup = site::create(&github.hub(&[]), &known, "pages").await?;
            settle(Arc::clone(&kasten), setup).await
        });
        assert!(matches!(setup, Ok(SiteSetup::Ready { .. })), "{setup:?}");
        Place {
            base,
            kasten,
            github,
        }
    }

    fn note(&self, title: &str, body: &str) -> String {
        let new = serde_json::json!({"kind": "page", "title": title, "date": "2026-10-20"});
        let new: NewNote = serde_json::from_value(new).unwrap();
        let made = self.kasten.create_with_body(
            &Actor::Human,
            &new,
            body,
            &[],
            &serde_json::Map::new(),
            "create",
            Instant::now(),
        );
        made.unwrap().meta.path
    }

    /// What the window would send for the note at `path`, its page being `body`.
    fn sending(&self, path: &str, id: Option<&str>, body: &str) -> PublishSend {
        let ask = PublishAsk {
            kind: PublishKind::Page,
            path: path.into(),
            ..PublishAsk::default()
        };
        let source = self.kasten.publish_source(&ask).unwrap();
        let css = "<link rel=\"stylesheet\" href=\"../look/site.css\"></head>";
        let text = |path: String, text: String| SiteFile {
            path,
            text: Some(text),
            ..SiteFile::default()
        };
        PublishSend {
            id: id.map(str::to_owned),
            ask,
            title: source.title.clone(),
            slug: source.slug.clone(),
            listed: false,
            pages: source
                .pages
                .iter()
                .map(|p| ItemPage {
                    path: p.path.clone(),
                    id: p.id.clone(),
                    title: p.title.clone(),
                    slug: p.slug.clone(),
                    mark: p.mark.clone(),
                })
                .collect(),
            files: vec![
                text(
                    format!("{}/index.html", source.slug),
                    page(body).replace("</head>", css),
                ),
                text("index.html".into(), page("Nothing here")),
                text("look/site.css".into(), "p{color:red}".into()),
            ],
        }
    }

    fn put(&self, send: PublishSend) -> Result<kasten_core::publish::Item, BackupError> {
        run(put(&self.github.hub(&[]), Arc::clone(&self.kasten), send))
    }

    fn take_back(&self, id: &str) -> Result<(), BackupError> {
        run(take_back(
            &self.github.hub(&[]),
            Arc::clone(&self.kasten),
            id.to_owned(),
        ))
    }

    fn uploads(&self) -> usize {
        self.github.mock.count("POST", "/repos/ada/pages/git/blobs")
    }

    fn slugs(&self) -> Vec<String> {
        let published = self.kasten.published().unwrap();
        published.items.into_iter().map(|i| i.item.slug).collect()
    }
}

#[test]
fn a_page_goes_out_changes_and_comes_back() {
    let place = Place::new("way");
    let path = place.note("Trip", "Words of the first day\n");
    let mut first = place.sending(
        &path,
        None,
        "<p>First <img src=\"files/0123456789abcdef.png\" alt=\"\"></p>",
    );
    first.files.push(SiteFile {
        path: "trip/files/0123456789abcdef.png".into(),
        base64: Some(STANDARD.encode(small_png(&[(b"tEXt", b"Author\0Grace")]))),
        ..SiteFile::default()
    });
    let item = place.put(first).unwrap();
    assert!(!item.id.is_empty() && !item.at.is_empty());
    let repo = place.github.repo("ada/pages");
    assert_eq!(
        repo.files().into_keys().collect::<Vec<_>>(),
        [
            ".kastenflow-site",
            ".nojekyll",
            "index.html",
            "look/site.css",
            "trip/files/0123456789abcdef.png",
            "trip/index.html",
        ]
    );
    assert_eq!(
        repo.bytes("trip/files/0123456789abcdef.png"),
        small_png(&[])
    );
    assert!(!repo.everything().contains("Grace"));
    assert_eq!(place.uploads(), 5);

    // Its pictures are remembered by what is in them.
    assert_eq!(item.pictures, ["0123456789abcdef.png"]);

    // The same address, only the page anew, and nothing of the first left.
    let item = place
        .put(place.sending(&path, Some(&item.id), "<p>Second</p>"))
        .unwrap();
    assert_eq!(place.uploads(), 6);
    assert_eq!(place.slugs(), ["trip"]);
    let all = place.github.repo("ada/pages").everything();
    assert!(all.contains("Second") && !all.contains("First") && !all.contains("0123456789abcdef"));

    place.take_back(&item.id).unwrap();
    assert!(place.slugs().is_empty());
    let repo = place.github.repo("ada/pages");
    let all = repo.everything();
    assert!(!all.contains("trip") && !all.contains("Trip") && !all.contains("Second"));
    // No commit ever led to an older one, or said more than that it is one.
    assert!(repo.commits.len() >= 4);
    for commit in repo.commits.values() {
        assert!(commit.parents.is_empty());
        assert_eq!(commit.message, "Update the site");
        assert_eq!(commit.author["email"], "ada@users.noreply.github.com");
    }
}

#[test]
fn a_page_taken_back_leaves_no_link_in_the_others() {
    let place = Place::new("links");
    let plan = place.note("Plan", "The plan\n");
    let trip = place.note("Trip", "The trip\n");
    let gone = place
        .put(place.sending(&plan, None, "<p>Plan</p>"))
        .unwrap();
    let link = "<p>See <a href=\"../plan/\">what we want</a>.</p>";
    // A link to what is not on the site does not go out.
    let bad = place.sending(&trip, None, "<a href=\"../secret/\">x</a>");
    assert!(
        place
            .put(bad)
            .unwrap_err()
            .message()
            .contains("not on the site")
    );
    place.put(place.sending(&trip, None, link)).unwrap();
    place.take_back(&gone.id).unwrap();
    let repo = place.github.repo("ada/pages");
    assert!(
        repo.text("trip/index.html")
            .contains("<p>See <span>what we want</span>.</p>")
    );
    assert!(!repo.everything().contains("plan"));
}

#[test]
fn a_page_with_a_script_or_changed_since_stays_here() {
    let place = Place::new("refused");
    let path = place.note("Trip", "Words\n");
    let before = place.github.writes();
    let bad = place.sending(&path, None, "<script>x</script>");
    assert!(place.put(bad).unwrap_err().message().contains("script"));
    let mut old = place.sending(&path, None, "<p>x</p>");
    old.pages[0].mark = "older".into();
    assert!(
        place
            .put(old)
            .unwrap_err()
            .message()
            .contains("changed since")
    );
    let mut wrong = place.sending(&path, None, "<p>x</p>");
    wrong.id = Some("nobody".into());
    assert!(place.put(wrong).is_err());
    assert_eq!(place.github.writes(), before);
    assert!(place.slugs().is_empty());
}

#[test]
fn a_repository_that_is_public_since_gets_nothing() {
    let place = Place::new("public");
    let path = place.note("Trip", "Words\n");
    place
        .github
        .state()
        .repos
        .get_mut("ada/pages")
        .unwrap()
        .private = false;
    let before = place.github.writes();
    let err = place
        .put(place.sending(&path, None, "<p>x</p>"))
        .unwrap_err();
    assert!(matches!(err, BackupError::PublicRepo { .. }), "{err:?}");
    assert_eq!(place.github.writes(), before);
}

#[test]
fn another_repository_under_the_same_name_is_not_written_to() {
    let place = Place::new("foreign");
    let path = place.note("Trip", "Words\n");
    let mut code = super::fake::FakeRepo {
        private: true,
        ..super::fake::FakeRepo::default()
    };
    code.push(&[("main.rs", "fn main() {}")]);
    place.github.add("ada/pages", code);
    let before = place.github.writes();
    assert!(place.put(place.sending(&path, None, "<p>x</p>")).is_err());
    assert_eq!(place.github.writes(), before);
    // And one that became a backup of notes is not either.
    let hub = place.github.hub(&["ada/pages"]);
    let send = place.sending(&path, None, "<p>x</p>");
    assert!(run(put(&hub, Arc::clone(&place.kasten), send)).is_err());
    assert_eq!(place.github.writes(), before);
}

#[test]
fn a_failure_on_the_way_leaves_the_site_as_it_was() {
    let place = Place::new("broken");
    let path = place.note("Trip", "Words\n");
    let before = place.github.repo("ada/pages").branches;
    for (method, end) in [
        ("GET", "/git/ref/heads/main"),
        ("POST", "/git/blobs"),
        ("POST", "/git/trees"),
        ("POST", "/git/commits"),
        ("PATCH", "/git/refs/heads/main"),
    ] {
        place.github.state().broken = Some((method, end));
        let err = place
            .put(place.sending(&path, None, "<p>x</p>"))
            .unwrap_err();
        assert!(!format!("{err:?}").contains(TOKEN), "{err:?}");
        assert_eq!(place.github.repo("ada/pages").branches, before, "{end}");
        assert!(place.slugs().is_empty());
    }
    place.github.state().broken = None;
    assert!(place.put(place.sending(&path, None, "<p>x</p>")).is_ok());
}

#[test]
fn a_page_the_vault_could_not_remember_is_said_and_can_be_sent_again() {
    let place = Place::new("unrecorded");
    let path = place.note("Trip", "Words\n");
    let record = place.base.join("vault/.kasten/published.json");
    let good = std::fs::read(&record).unwrap();
    let send = place.sending(&path, None, "<p>x</p>");
    let file = record.clone();
    place.github.state().then = Some(Box::new(move || std::fs::write(file, "{").unwrap()));
    let said = place.put(send.clone()).unwrap_err().message();
    assert!(said.contains("“Trip” is on the web now"), "{said}");
    assert!(said.contains("could not remember it"), "{said}");
    let there = || {
        place
            .github
            .repo("ada/pages")
            .files()
            .contains_key("trip/index.html")
    };
    assert!(there());
    // Nothing goes out while the record does not read.
    let before = place.github.writes();
    assert!(place.put(send.clone()).is_err());
    assert_eq!(place.github.writes(), before);
    std::fs::write(&record, good).unwrap();
    // Also when the page is another by now.
    place
        .put(place.sending(&path, None, "<p>later</p>"))
        .unwrap();
    assert!(there());
    assert_eq!(place.slugs(), ["trip"]);
}

#[test]
fn what_another_computer_sends_meanwhile_is_kept() {
    let place = Place::new("race");
    let path = place.note("Trip", "Words\n");
    place.github.state().others = 2;
    place.put(place.sending(&path, None, "<p>x</p>")).unwrap();
    let files = place.github.repo("ada/pages").files();
    assert!(files.contains_key("other/index.html") && files.contains_key("trip/index.html"));
    // It does not go on trying for ever.
    place.github.state().others = 9;
    let id = place.kasten.published().unwrap().items[0].item.id.clone();
    assert!(place.take_back(&id).is_err());
    assert_eq!(place.slugs(), ["trip"]);
}

#[test]
fn a_deleted_repository_lets_its_pages_go_and_another_be_chosen() {
    let place = Place::new("deleted");
    let trip = place.note("Trip", "The trip\n");
    let item = place
        .put(place.sending(&trip, None, "<p>Trip</p>"))
        .unwrap();
    let there = || {
        run(async {
            let known = known(&place.kasten).await.unwrap();
            still_there(&place.github.hub(&[]), known).await.is_some()
        })
    };
    place.github.state().repos.clear();
    // This sign-in may only not see it: the pages are still up.
    let err = place.take_back(&item.id).unwrap_err();
    assert!(err.message().contains("still up"), "{}", err.message());
    assert_eq!(place.slugs(), ["trip"]);
    assert!(there());
    place.github.state().up = false;
    place.take_back(&item.id).unwrap();
    assert!(place.slugs().is_empty());
    assert!(!there());
}

#[test]
fn a_page_of_another_computer_at_the_same_address_is_never_replaced() {
    let place = Place::new("two-computers");
    let path = place.note("Trip", "Words\n");
    let other = "<p>From the other computer</p>";
    place
        .github
        .state()
        .repos
        .get_mut("ada/pages")
        .unwrap()
        .push(&[("trip/index.html", other), ("trip/day/index.html", other)]);
    let before = place.github.writes();
    let said = place
        .put(place.sending(&path, None, "<p>Mine</p>"))
        .unwrap_err()
        .message();
    assert!(said.contains("Get the latest"), "{said}");
    assert_eq!(place.github.writes(), before);
    let repo = place.github.repo("ada/pages");
    assert_eq!(repo.text("trip/index.html"), other);
    assert!(place.slugs().is_empty());
}

#[test]
fn a_page_whose_answer_was_lost_can_be_sent_again() {
    let place = Place::new("lost-answer");
    let path = place.note("Trip", "Words\n");
    let send = place.sending(&path, None, "<p>x</p>");
    let html = send.files[0].text.clone().unwrap();
    let mut state = place.github.state();
    let repo = state.repos.get_mut("ada/pages").unwrap();
    repo.push(&[("trip/index.html", html.as_str())]);
    drop(state);
    place.put(send).unwrap();
    assert_eq!(place.slugs(), ["trip"]);
}
