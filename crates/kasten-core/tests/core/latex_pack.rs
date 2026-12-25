//! The person's own maths commands, and a paper packed to hand in with them.

use std::fs;

use crate::common::{NOW, TempVault, dev_vault};
use kasten_core::history::Actor;
use kasten_core::latex::{MACROS_FILE, MathMacrosSaved};
use kasten_core::{Kasten, PaperFile};

fn open() -> (TempVault, Kasten) {
    let t = dev_vault();
    let folder = t.vault.root().join("projects/photo-organiser/latex/paper");
    fs::create_dir_all(folder.join("figs")).unwrap();
    fs::write(
        folder.join("main.tex"),
        "\\documentclass{article}\n\\InputIfFileExists{kasten-macros}{}{}\n\\begin{document}\n\\cite{own2020}\n\\includegraphics{figs/a}\n\\bibliography{references}\n\\end{document}\n",
    )
    .unwrap();
    fs::write(folder.join("kasten-latex.yaml"), "bibliography: vault\n").unwrap();
    fs::write(folder.join("figs/a.pdf"), "%PDF-").unwrap();
    fs::write(folder.join("figs/b.pdf"), "%PDF-").unwrap();
    let k = Kasten::open(t.vault.root()).unwrap();
    k.start_history().unwrap();
    (t, k)
}

fn save(k: &Kasten, base: &str, text: &str) -> MathMacrosSaved {
    k.save_math_macros(&Actor::Human, base, text, NOW).unwrap()
}

#[test]
fn maths_commands_are_never_written_over_a_change_made_elsewhere() {
    let (t, k) = open();
    assert_eq!(k.math_macros().unwrap().text, "");
    let MathMacrosSaved::Saved { file } = save(&k, "", "\\newcommand{\\R}{\\mathbb{R}}\n") else {
        panic!("the first save makes the file")
    };
    let path = t.vault.root().join(MACROS_FILE);
    fs::write(&path, "% from another computer\n").unwrap();
    let MathMacrosSaved::Changed { file: now } = save(&k, &file.hash, "mine\n") else {
        panic!("the file changed since")
    };
    assert_eq!(now.text, "% from another computer\n");
    assert_eq!(
        fs::read_to_string(&path).unwrap(),
        "% from another computer\n"
    );
    // Told what it says now, the person can keep theirs.
    save(&k, &now.hash, "mine\n");
    assert_eq!(k.math_macros().unwrap().text, "mine\n");
}

#[test]
fn a_paper_is_packed_with_the_vaults_works_and_commands_and_the_vault_stays_as_it_is() {
    let (t, k) = open();
    save(&k, "", "\\newcommand{\\R}{\\mathbb{R}}\n");
    let bib = t.vault.root().join("sources/references.bib");
    fs::create_dir_all(bib.parent().unwrap()).unwrap();
    fs::write(
        &bib,
        "@article{own2020,\n  title = {A}\n}\n\n@book{other, title = {B}}\n",
    )
    .unwrap();
    let pack = k
        .pack_paper("projects/photo-organiser/latex/paper", false)
        .unwrap();
    let names: Vec<_> = pack.files.iter().map(|(name, _)| name.as_str()).collect();
    assert_eq!(
        names,
        [
            "figs/a.pdf",
            "kasten-macros.tex",
            "main.tex",
            "references.bib"
        ]
    );
    assert_eq!(pack.report.left_out, ["figs/b.pdf"]);
    assert!(
        pack.report.findings.is_empty(),
        "{:?}",
        pack.report.findings
    );
    let PaperFile::Text(cut) = &pack.files[3].1 else {
        panic!("the bibliography is cut to the works cited")
    };
    assert!(cut.contains("own2020") && !cut.contains("other"));
    assert!(fs::read_to_string(&bib).unwrap().contains("other"));
}
