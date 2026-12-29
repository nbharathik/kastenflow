use super::*;

const PAGE: &str = r##"<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<title>How to Take Smart Notes &mdash; A Review | Example Blog</title>
<meta property="og:title" content="How to Take Smart Notes: A Review">
<style>body { color: red }</style>
<script>alert("no")</script>
</head>
<body>
<nav><a href="/">Home</a> <a href="/about">About</a></nav>
<header><h1>Example Blog</h1></header>
<main>
<article>
  <h1>How to Take Smart Notes</h1>
  <p>By <a href="/people/ada">Ada</a> &middot; <time>2026-09-20</time></p>
  <p>The   slip-box is <strong>simple</strong>:
     one idea per note, in <em>your own</em> words.<br>Then link it.</p>
  <h2>Three kinds of notes</h2>
  <ol>
    <li>Fleeting notes</li>
    <li>Literature notes, with <a href="https://example.org/lit?x=1&amp;y=2">sources</a>
      <ul><li>short</li><li>in your words</li></ul>
    </li>
    <li>Permanent notes</li>
  </ol>
  <blockquote><p>Writing is thinking.</p></blockquote>
  <figure><img src="images/slipbox.png" alt="A slip-box"><figcaption>Luhmann's box</figcaption></figure>
  <pre><code>note --link   other
  indented</code></pre>
  <p>Inline <code>code</code> &amp; an <a href="#top">anchor</a>.</p>
  <table><tr><th>Kind</th><th>Lives</th></tr><tr><td>Fleeting</td><td>days</td></tr></table>
  <hr>
  <p>Unclosed paragraph
  <p>Next one &lt;3 &#233;t&eacute; &#x2014; done</p>
  <div class="share"><button>Share</button><form><input name="q"></form></div>
</article>
</main>
<footer>Copyright</footer>
</body></html>"##;

#[test]
fn keeps_an_articles_text_as_markdown() {
    let clipped = clip("https://example.com/blog/smart-notes.html", PAGE);
    assert_eq!(clipped.title, "How to Take Smart Notes: A Review");
    assert_eq!(
        clipped.markdown,
        concat!(
            "# How to Take Smart Notes\n\n",
            "By [Ada](https://example.com/people/ada) · 2026-09-20\n\n",
            "The slip-box is **simple**: one idea per note, in *your own* words.  \nThen link it.\n\n",
            "## Three kinds of notes\n\n",
            "1. Fleeting notes\n",
            "2. Literature notes, with [sources](https://example.org/lit?x=1&y=2)\n",
            "   - short\n",
            "   - in your words\n",
            "3. Permanent notes\n\n",
            "> Writing is thinking.\n\n",
            "![A slip-box](https://example.com/blog/images/slipbox.png)\n\n",
            "*Luhmann's box*\n\n",
            "```\nnote --link   other\n  indented\n```\n\n",
            "Inline `code` & an anchor.\n\n",
            "| Kind | Lives |\n| --- | --- |\n| Fleeting | days |\n\n",
            "---\n\n",
            "Unclosed paragraph\n\n",
            "Next one <3 été — done\n",
        )
    );
}

#[test]
fn words_of_different_paragraphs_never_run_together() {
    let md = |body: &str| {
        clip(
            "https://example.com/",
            &format!("<article>{body}</article>"),
        )
        .markdown
    };
    assert_eq!(
        md(
            "<ol start=3><li><p>One.</p><p>Two.</p></li><li><div><p>Run:</p><pre>a\n  b</pre></div>then<ul><li><p>x</p></li></ul></li></ol>"
        ),
        "3. One.  \n   Two.\n4. Run:\n\n   ```\n   a\n     b\n   ```\n\n   then\n   - x\n"
    );
    assert_eq!(
        md(
            "<table><caption>Prices</caption><tr><th colspan=2>Both</th><th>C</th></tr><tr><td><p>a</p><p>b</p></td><td><ul><li>c</li><li>d</li></ul></td><td>e|f</td></tr></table>"
        ),
        "*Prices*\n\n| Both |  | C |\n| --- | --- | --- |\n| a b | c d | e\\|f |\n"
    );
    assert_eq!(
        md(
            "<my-text><h2>Head</h2><p>One</p><p>Two</p></my-text><a href=/x><h3>Title</h3><p>More</p></a>"
        ),
        "## Head\n\nOne\n\nTwo\n\n[Title More](https://example.com/x)\n"
    );
    assert_eq!(
        md(
            "<table><tr><td><h2>Old page</h2><p>Words</p><table><tr><td>1</td></tr></table></td></tr></table>"
        ),
        "## Old page\n\nWords\n\n| 1 |\n| --- |\n"
    );
    assert_eq!(
        md("<b><p>Bold</p></b><p>x<b><br>y</b></p>"),
        "Bold\n\nx  \n**y**\n"
    );
    // Many sites end the lines of code with <br>.
    assert_eq!(
        md("<pre><code>a<br><span>b</span><br></code></pre>"),
        "```\na\nb\n```\n"
    );
}

#[test]
fn takes_the_main_part_or_else_the_body() {
    let page = "<html><head><title>Plain</title></head><body><nav>Menu</nav><div><p>Only text.</p></div><script>x()</script></body></html>";
    let clipped = clip("https://example.com/", page);
    assert_eq!(clipped.title, "Plain");
    assert_eq!(clipped.markdown, "Only text.\n");
    let main = "<body><p>Outside</p><div role=\"main\"><p>Inside</p></div></body>";
    assert_eq!(clip("https://example.com/", main).markdown, "Inside\n");
    // No title at all: the first heading, else the address.
    assert_eq!(
        clip("https://example.com/x", "<h2>Heading</h2><p>t</p>").title,
        "Heading"
    );
    assert_eq!(
        clip("https://example.com/notes/x", "<p>t</p>").title,
        "example.com/notes/x"
    );
}

#[test]
fn reads_only_a_pages_title() {
    let url = "https://example.com/blog/smart-notes.html";
    assert_eq!(title_of(url, PAGE), "How to Take Smart Notes: A Review");
    // A page cut off after its head, as a limited fetch leaves it, still has one.
    let head = &PAGE[..PAGE.find("<body>").unwrap()];
    assert_eq!(title_of(url, head), "How to Take Smart Notes: A Review");
    // Line breaks and runs of spaces in a title are one space.
    assert_eq!(
        title_of(url, "<title>\n  Two\n   lines </title>"),
        "Two lines"
    );
    // Without one, the address without its scheme.
    assert_eq!(
        title_of("https://example.com/notes/x/", "<p>t</p>"),
        "example.com/notes/x"
    );
}

#[test]
fn a_title_that_turns_its_text_round_is_kept_as_it_is_written() {
    let url = "https://example.com/x";
    for title in [
        "\u{202E}moc.knab\u{202C}\u{200B}",
        "&#x202E;moc.knab&#x2069;",
    ] {
        let page = format!("<title>Sign in {title}</title>");
        assert_eq!(title_of(url, &page), "Sign in moc.knab", "{title:?}");
    }
    // A title of nothing but such marks is no title.
    let page = "<title>\u{200F}\u{FEFF}</title><h1>Heading</h1>";
    assert_eq!(title_of(url, page), "Heading");
    let blank = WebCapture {
        url: url.to_owned(),
        title: "\u{200F}\u{FEFF}".to_owned(),
        via: "browser".to_owned(),
        ..WebCapture::default()
    };
    assert_eq!(blank.preview().unwrap().title, "example.com");
    // The joiners that hold an emoji or a word together stay.
    assert_eq!(
        shown_title("👩\u{200D}🚀 می\u{200C}خواهم"),
        "👩\u{200D}🚀 می\u{200C}خواهم"
    );
}

#[test]
fn resolves_links_against_the_page() {
    let base = "https://example.com/a/b/page.html?q=1#frag";
    assert_eq!(resolve(base, "c.png"), "https://example.com/a/b/c.png");
    assert_eq!(resolve(base, "../c.png"), "https://example.com/a/c.png");
    assert_eq!(resolve(base, "/root.png"), "https://example.com/root.png");
    assert_eq!(
        resolve(base, "//cdn.example.net/x.png"),
        "https://cdn.example.net/x.png"
    );
    assert_eq!(resolve(base, "https://other.org/"), "https://other.org/");
    assert_eq!(
        resolve(base, "mailto:ada@example.com"),
        "mailto:ada@example.com"
    );
    assert_eq!(
        resolve(base, "?page=2"),
        "https://example.com/a/b/page.html?page=2"
    );
}

#[test]
fn a_page_cannot_write_markdown_that_does_more_than_it_shows() {
    let page = r#"<article>
<p><a href="https://ok.example/">x](javascript:alert(1)) [y</a></p>
<p><a href="JavaScript:alert(2)">click</a> and <a href=" data:text/html,x">data</a></p>
<p><a href="https://example.com/a (b)">spaced</a></p>
<p><img src="javascript:alert(3)" alt="gone"><img src="/i.png" alt="a]b"></p>
<p>[click](javascript:alert(4)) &lt;img src=x onerror=alert(5)&gt; &lt;3 C:\temp</p>
<p><code>a`[x](javascript:alert(6))</code></p>
<pre><code class="language-js```">```
[y](javascript:alert(7))</code></pre>
</article>"#;
    let md = clip("https://example.com/post", page).markdown;
    // Outside code, every link leads to the web: any other `](` is escaped.
    for part in md.split("\n\n").filter(|p| !p.starts_with('`')) {
        for (at, _) in part.match_indices("](") {
            let to = part[at + 2..].to_lowercase();
            assert!(
                part[..at].ends_with('\\') || to.starts_with("https://"),
                "{part}"
            );
        }
    }
    assert!(
        md.contains(r"[x\](javascript:alert(1)) \[y](https://ok.example/)"),
        "{md}"
    );
    assert!(md.contains("click and data"), "{md}");
    assert!(
        md.contains("[spaced](https://example.com/a%20%28b%29)"),
        "{md}"
    );
    assert!(!md.contains("gone"), "{md}");
    assert!(md.contains(r"![a\]b](https://example.com/i.png)"), "{md}");
    assert!(md.contains(r"\[click\](javascript:alert(4))"), "{md}");
    assert!(md.contains(r"\<img src=x onerror=alert(5)>"), "{md}");
    assert!(md.contains(r"<3 C:\\temp"), "{md}");
    assert!(md.contains("``a`[x](javascript:alert(6))``"), "{md}");
    assert!(
        md.contains("````js\n```\n[y](javascript:alert(7))\n````"),
        "{md}"
    );
}

/// What `work` gives, or none when it takes over `seconds`.
fn within<T: Send + 'static>(seconds: u64, work: impl FnOnce() -> T + Send + 'static) -> Option<T> {
    let (tell, heard) = std::sync::mpsc::channel();
    std::thread::Builder::new()
        .stack_size(16 << 20)
        .spawn(move || tell.send(work()))
        .unwrap();
    heard
        .recv_timeout(std::time::Duration::from_secs(seconds))
        .ok()
}

#[test]
fn text_and_code_stay_what_the_page_shows() {
    let page = include_str!("../../../../fixtures/clip/words.html");
    let md = clip("https://example.com/post", page).markdown;
    let found = crate::extract::extract(&md);
    assert!(found.links.is_empty(), "{:?}\n{md}", found.links);
    assert!(found.tasks.is_empty(), "{:?}\n{md}", found.tasks);
    assert!(found.headings.is_empty(), "{:?}\n{md}", found.headings);
    // The window's own test reads the same Markdown.
    assert_eq!(md, include_str!("../../../../fixtures/clip/words.md"));
}

#[test]
fn ordinary_words_get_no_backslash() {
    for words in [
        "It costs $5 or $10, ~5 min each",
        "if a == b and c == d",
        "The formula $x^2$ and $$y$$",
        "R&D, AT&T; 1 < 2 & 3 > 2",
        "Wait! Now -5 degrees, 3.5 or 1984.",
        "snake_case and 2 * 3 * 4",
        "#tag and +1 and >",
        "--- as a dash",
    ] {
        let html = words
            .replace('&', "&amp;")
            .replace('<', "&lt;")
            .replace('>', "&gt;");
        let md = clip("https://example.com/", &format!("<p>{html}</p>")).markdown;
        assert_eq!(md, format!("{words}\n"));
    }
    let kept = |html: &str| clip("https://example.com/", html).markdown;
    // Maths over several lines stays maths.
    assert_eq!(kept("<p>$$<br>x<br>$$</p>"), "$$  \nx  \n$$\n");
    // Beside code that holds a dollar, a price stays a price.
    assert_eq!(kept("<p>$5 for <code>$x</code></p>"), "\\$5 for `$x`\n");
    assert_eq!(kept("<p>1. One</p><p>2) Two</p>"), "1\\. One\n\n2\\) Two\n");
    assert_eq!(kept("<b><i>both</i></b>"), "***both***\n");
    assert_eq!(kept("<kbd>Ctrl</kbd><kbd>C</kbd>"), "`Ctrl` `C`\n");
    assert_eq!(
        kept("<pre><code class=\"language-rust\">a\r\nb</code></pre>"),
        "```rust\na\nb\n```\n"
    );
}

#[test]
fn an_anchor_without_an_address_leaves_the_page_as_it_is() {
    let md = clip(
        "https://example.com/",
        "<a name=top><h2>One</h2><p>Text <a href=/b>link</a> on.</p><p><a href=/c>open <a href=/d>next</a></p>",
    )
    .markdown;
    assert_eq!(
        md,
        "## One\n\nText [link](https://example.com/b) on.\n\n[open](https://example.com/c)[next](https://example.com/d)\n"
    );
}

#[test]
fn a_page_of_any_shape_is_read_quickly_and_stays_small() {
    let many = |part: &str, times: usize| part.repeat(times);
    let nested = many("<ul><li>x", 120) + &many("<li>an item", 2000);
    let shapes = [
        ("anchors", many("<a name=x>", 200) + "end"),
        ("links", many("<a href=\"#x\">", 200) + "end"),
        (
            "links in tables",
            many("<a href=\"#x\"><table>", 100) + "end",
        ),
        ("lists", nested),
        (
            "lists in lists",
            many("<ul><li>", 120) + &many("<li>an item", 2000),
        ),
        (
            "numbered",
            many("<ol><li>x", 200) + &many("<li>an item", 50_000),
        ),
        (
            "quotes",
            many("<blockquote>", 200) + &many("<p>x</p>", 100_000),
        ),
        (
            "cells",
            format!(
                "<table><tr>{}{}",
                many("<td>", 4_000),
                many("<tr><td>", 4_000)
            ),
        ),
        ("signs", many("&", 1_000_000)),
        ("dollars", many("$$ a<br>", 100_000)),
        ("tildes", many("~a ", 100_000)),
        ("backticks", many("` ", 100_000)),
    ];
    let mut wrong = Vec::new();
    for (name, html) in shapes {
        let sent = html.len();
        let started = std::time::Instant::now();
        // Far less in the app; an unoptimised build on a busy computer gets more time.
        let md = within(6, move || {
            clip("https://example.com/", &format!("<article>{html}")).markdown
        });
        let size = md.map(|md| md.len());
        println!(
            "{name}: {sent} bytes, {size:?} kept, {:?}",
            started.elapsed()
        );
        if size.is_none_or(|size| size == 0 || size > 500_000) {
            wrong.push(name);
        }
    }
    assert!(wrong.is_empty(), "{wrong:?}");
}

#[test]
fn lists_go_on_after_the_twentieth_level() {
    let html = format!(
        "{}{}",
        "<ul><li>x".repeat(30),
        "</ul>".repeat(29) + "<li>last"
    );
    let md = clip("https://example.com/", &html).markdown;
    assert_eq!(md.lines().count(), 31, "{md}");
    assert!(md.starts_with("- x\n  - x\n    - x\n"), "{md}");
    assert!(md.ends_with("\n- last\n"), "{md}");
    let first = clip(
        "https://example.com/",
        "<ul><li><ul><li>a<li>b</ul><li>c</ul>",
    )
    .markdown;
    assert_eq!(first, "- - a\n  - b\n- c\n");
}
