//! What a page may hold, and what stops it.

use super::super::address::{Leads, leads};
use super::super::html::{About, POLICY, check, without_links};
use super::{SITE, page};

const AT: About = About {
    path: "trip/day-one/index.html",
    site: SITE,
    listed: false,
};

fn refused(html: &str) -> String {
    match check(html, &AT) {
        Err(why) => why,
        Ok(_) => panic!("this went through: {html}"),
    }
}

#[test]
fn a_page_of_the_renderer_goes_through() {
    let html = page(
        r##"<a class="skip" href="#main">Skip</a><main id="main"><h2 id="a">A &amp; b</h2>
<p>Text &lt;script&gt; as words, 1 &gt; 0 > -1. <a href="https://example.com/?a=1&amp;b=2" rel="noopener noreferrer nofollow">out</a>
<a href="mailto:ada@example.com">mail</a> <a href="../">up</a> <a href="../day-two/#b">next</a></p>
<ul><li class="task"><input type="checkbox" disabled checked> Done</li></ul>
<figure><img src="../files/0123456789abcdef.png" alt="A &quot;view&quot;" width="10" height="5" loading="lazy"></figure>
<details class="toggle" open><summary>More</summary><p>x</p></details>
<math xmlns="http://www.w3.org/1998/Math/MathML" display="block"><semantics><mrow><mi mathvariant="normal">x</mi><mo stretchy="false">(</mo></mrow><annotation encoding="application/x-tex">x(</annotation></semantics></math>
<pre data-lang="html"><code>&lt;b onclick="x"&gt;</code></pre><hr /></main>"##,
    )
    .replace(
        "<title>",
        "<link rel=\"stylesheet\" href=\"../../look/site.css\">\n<meta property=\"og:image\" content=\"https://ada.github.io/pages/trip/files/0123456789abcdef.png\">\n<title>",
    );
    assert_eq!(
        check(&html, &AT).unwrap(),
        [
            "look/site.css",
            "trip/files/0123456789abcdef.png",
            "trip/index.html",
            "trip/day-two/index.html",
            "trip/files/0123456789abcdef.png",
        ]
    );
}

#[test]
fn nothing_that_runs_loads_or_sends_goes_through() {
    for body in [
        "<script>alert(1)</script>",
        "<SCRIPT src='x.js'></SCRIPT>",
        "<script\n>1</script>",
        "<p onclick=\"x()\">a</p>",
        "<p OnClick='x()'>a</p>",
        "<img src=\"a.png\"onerror=\"x()\">",
        "<img src=a.png onerror=x()>",
        "<p style=\"color:red\">a</p>",
        "<style>p{}</style>",
        "<iframe src=\"x\"></iframe>",
        "<iframe srcdoc=\"x\"></iframe>",
        "<object data=\"x\"></object>",
        "<embed src=\"x\">",
        "<form action=\"x\"></form>",
        "<input type=\"text\" disabled>",
        "<input type=\"checkbox\">",
        "<button>a</button>",
        "<base href=\"https://example.com/\">",
        "<meta http-equiv=\"refresh\" content=\"0;url=https://example.com\">",
        "<meta name=\"generator\" content=\"x\">",
        "<link rel=\"stylesheet\" href=\"https://example.com/a.css\">",
        "<link rel=\"preconnect\" href=\"../\">",
        "<link rel=\"stylesheet\">",
        "<img src=\"https://example.com/a.png\" alt=\"\">",
        "<img src=\"//example.com/a.png\" alt=\"\">",
        "<img src=\"data:image/png;base64,AA\" alt=\"\">",
        "<img src=\"../files/0123456789abcdef.svg\" alt=\"\">",
        "<img srcset=\"a.png 2x\" alt=\"\">",
        "<video src=\"a.mp4\"></video>",
        "<svg><use href=\"#a\"/></svg>",
        "<svg><foreignObject></foreignObject></svg>",
        "<svg><rect fill=\"url(https://example.com/a)\"/></svg>",
        "<math><mglyph src=\"x\"/></math>",
        "<math><mrow href=\"javascript:x\"></mrow></math>",
        "<a href=\"javascript:alert(1)\">a</a>",
        "<a href=\"JaVaScRiPt:alert(1)\">a</a>",
        "<a href=\"java&#115;cript:alert(1)\">a</a>",
        "<a href=\"javascript&colon;alert(1)\">a</a>",
        "<a href=\"java&#10;script:alert(1)\">a</a>",
        "<a href=\"&#1;javascript:alert(1)\">a</a>",
        "<a href=\"data:text/html,x\">a</a>",
        "<a href=\"vbscript:x\">a</a>",
        "<a href=\"file:///etc/passwd\">a</a>",
        "<a href=\"../../../other/\">a</a>",
        "<a href=\"/other/\">a</a>",
        "<a href=\"\\\\example.com\">a</a>",
        "<a href=\"#a\" ping=\"https://example.com\">a</a>",
        "<a href=\"#a\" href=\"javascript:x\">a</a>",
        "<!-- the draft -->",
        "<![CDATA[x]]>",
        "<?php x ?>",
        "a < b",
        "<p title=\"a",
        "<p title=\"</title><script>x</script>\">a</p>",
        "<p data-path=\"private/a.md\">a</p>",
        "<textarea></textarea>",
        "<noscript></noscript>",
        "<template></template>",
        "a\0b",
    ] {
        refused(&page(body));
    }
    // The same in the head, where a browser would see it first.
    refused(&page("").replace("<title>", "<title></title><script></script><title>"));
}

#[test]
fn a_page_says_first_what_it_may_load() {
    let good = page("");
    assert!(check(&good, &AT).is_ok());
    let policy = format!("<meta http-equiv=\"Content-Security-Policy\" content=\"{POLICY}\">\n");
    for bad in [
        good.replace(&policy, ""),
        good.replace("img-src 'self'", "img-src *"),
        good.replace(POLICY, &format!("{POLICY}; script-src 'self'")),
        good.replace(&policy, "")
            .replace("</head>", &format!("{policy}</head>")),
        good.replace("<meta charset=\"utf-8\">\n", ""),
        good.replace("utf-8", "utf-7"),
        good.replace("<head>", "<head>words"),
        good.replace("<!doctype html>", ""),
        good.replace("</head>", &format!("{policy}</head>")),
        String::new(),
        "é".into(),
    ] {
        refused(&bad);
    }
}

#[test]
fn a_page_nobody_wants_listed_says_so() {
    let bare = page("").replace("noindex", "all");
    assert!(refused(&bare).contains("search engines"));
    let listed = About { listed: true, ..AT };
    assert!(check(&bare, &listed).is_ok());
}

#[test]
fn a_picture_for_other_sites_is_one_of_this_site() {
    for bad in ["https://example.com/a.png", "../files/0123456789abcdef.png"] {
        let meta = format!("<meta property=\"og:image\" content=\"{bad}\"></head>");
        refused(&page("").replace("</head>", &meta));
    }
}

#[test]
fn an_address_leads_where_a_browser_would_go() {
    let of = |value| leads(value, "trip/day-one/index.html", SITE);
    let inside = |path: &str| Some(Leads::Inside(path.into()));
    assert_eq!(of("#a"), Some(Leads::Here));
    assert_eq!(of("./"), inside("trip/day-one/index.html"));
    assert_eq!(of(".."), inside("trip/index.html"));
    assert_eq!(of("../../"), inside("index.html"));
    assert_eq!(of("../caf%C3%A9/"), inside("trip/café/index.html"));
    assert_eq!(of("https://ada.github.io/pages/a/"), inside("a/index.html"));
    assert_eq!(of("https://ada.github.io/other/"), Some(Leads::Away));
    assert_eq!(of("/pages/look/site.css"), inside("look/site.css"));
    let own = leads("/a/", "404.html", "https://notes.example.org/");
    assert_eq!(own, inside("a/index.html"));
    assert_eq!(of("tel:+123"), Some(Leads::Away));
    for bad in [
        "",
        "https:/x",
        "https://",
        "a",
        "a%zz/",
        "../../../a/",
        "x:y",
        "?a",
    ] {
        assert_eq!(of(bad), None, "{bad}");
    }
}

#[test]
fn links_to_what_is_gone_become_words() {
    let html = page(
        r##"<p><a href="../../plan/">My <em>plan</em></a>, <a href="../">up</a>, <a href="https://ada.github.io/pages/plan/">whole</a></p>"##,
    );
    let gone = |path: &str| path == "plan/index.html";
    let text = without_links(&html, AT.path, SITE, &gone).unwrap();
    assert!(text.contains(
        r##"<p><span>My <em>plan</em></span>, <a href="../">up</a>, <span>whole</span></p>"##
    ));
    // The rest of the page is as it was.
    let (before, after) = html.split_once("<p>").unwrap();
    assert!(text.starts_with(before) && text.ends_with(after.split_once("</p>").unwrap().1));
    assert!(without_links(&html, AT.path, SITE, &|_| false).is_none());
}
