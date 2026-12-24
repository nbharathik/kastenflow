use super::*;

fn shown(html: &str) -> Shown {
    let find = |hash: &str| (hash == "abc1").then(|| "Trips/Lake/boat (1).png".to_owned());
    let titles = HashSet::from(["packing list".to_owned()]);
    let around = Around {
        file: Some(&find),
        titles: Some(&titles),
        ..Around::default()
    };
    markdown(html, &around)
}

#[test]
fn reads_evernotes_own_elements() {
    let html = r#"<?xml version="1.0"?><!DOCTYPE en-note SYSTEM "x"><en-note>
<div>We go to the <b>lake</b>.</div><div><br/></div>
<div><en-todo checked="true"/>Book the boat</div>
<div><en-todo/>Ask Ana</div>
<en-media type="image/png" hash="abc1"/>
<ul style="--en-todo:true;"><li style="--en-checked:false;"><div>Rope</div></li><li style="--en-checked:true;"><div>Map</div></li></ul>
<div>See <a href="evernote:///view/1/s1/g/g/">Packing list</a>, <span style="--en-highlight:yellow;">soon</span>.</div>
<div style="-en-codeblock:true;"><div>let a = 1;</div><div>let b = 2;</div></div>
<en-crypt hint="x">AAAA</en-crypt>
<en-media type="image/png" hash="ffff"/>
</en-note>"#;
    let shown = shown(html);
    assert_eq!(
        shown.text,
        "We go to the **lake**.\n\n- [x] Book the boat\n- [ ] Ask Ana\n\n![](Trips/Lake/boat%20%281%29.png)\n\n- [ ] Rope\n- [x] Map\n\nSee [[Packing list]], <span style=\"background-color: yellow\">soon</span>.\n\n```\nlet a = 1;\nlet b = 2;\n```\n"
    );
    assert_eq!((shown.missing, shown.encrypted), (1, 1));
    assert_eq!(shown.files, ["abc1"]);
}

#[test]
fn reads_a_page_with_pictures_beside_it() {
    let html = "<html><head><title>Lake</title></head><body><h1>Lake</h1><p>One</p><img src=\"../img/a b.png\"><a href=\"https://a.example/x\">x</a></body></html>";
    assert_eq!(
        html_markdown(html),
        "# Lake\n\nOne\n\n![](%2E%2E/img/a%20b.png)[x](https://a.example/x)\n"
    );
}
