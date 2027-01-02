# Papers and references

Read PDFs and pages you kept from the web, mark what matters, and cite your sources in
pages, slides and LaTeX. The PDF is never changed: your highlights stand in a file beside it.

- [Open a PDF](#open-a-pdf)
- [Highlight and comment](#highlight-and-comment)
- [Turn highlights into notes](#turn-highlights-into-notes)
- [Find a highlight again](#find-a-highlight-again)
- [Keep a list of your papers](#keep-a-list-of-your-papers)
- [Add a paper](#add-a-paper)
- [Cite in a page](#cite-in-a-page)
- [Compare papers](#compare-papers)
- [Which files KastenFlow writes](#which-files-kastenflow-writes)

## Open a PDF

Drop a PDF on the window, or press `Ctrl+O` (**Import a PDF…** in the palette). It is copied into
your vault and opens in the reader. All your PDFs stand at the top of **Highlights**, which is in
**All views** at the foot of the sidebar.

![A PDF in the reader with highlighted passages and the small window of one highlight: five colours, a comment and Make card](screenshots/pdf-reader.webp)

A PDF opens where you left it. The row above it has the page (click it to type another), the
zoom, find and the highlights. **More** has the contents, and white, warm or dark paper, which
changes only how the pages are drawn.

| Keys | What they do |
| --- | --- |
| `Space`, `Page Down`, `Home`, `End` | Read on, to the start, to the end |
| `←` `→` | The page before, the next page |
| `Ctrl+F` or `/` | Find; `Enter` and `Shift+Enter` go from match to match |
| `+` `-` `0` | Larger, smaller, fit the width |
| `N`, `Shift+N`, `Enter` | The next highlight, the one before, open it |
| `V` | Select without a mouse: the arrows move, with `Shift` they select more |
| `1` to `5`, `C` | Highlight what is selected in a colour, or with a comment |
| `O`, `H` | Show or hide the contents, the highlights |
| `Alt+←` | Back to where you were before a link, a chapter or a typed page |

- **Contents** shows the PDF's chapters, or all its pages small.
- **Clip a figure to the gallery** lets you drag a box around a figure. The picture is kept in
  your vault and remembers its paper, page and box, so a slide can show and cite it.
- **Ask AI about these pages…** opens a [chat](chat.md) with up to ten pages you name, with their
  highlights if you like.
- **A PDF with a password** asks for it. KastenFlow keeps the password only until you close the
  app.

## Highlight and comment

Select words and pick one of five colours, or **Comment** to say why. A passage may run over
lines and pages. Click a highlight to change its colour, write a comment, copy its text or a link
to it, make a card, have it explained in the chat, or remove it. A comment is kept however you
leave its box.

A page you [kept from the web](captures.md) can be highlighted in the same way.

If the PDF holds marks from another app, a line offers to copy them into your highlights.

**Pictures in a kept page** lie in your vault with it. A picture that is still on the web
shows as a quiet box with its description, and nothing is fetched before you click: **Show once**
shows it until you close the page, **Keep in my notes** brings it into your vault, **Open** shows
it in the browser.

## Turn highlights into notes

- **Make card** on a highlight makes a note with the quotation and a link back to its place.
- **Insert in page** adds the quotation, its citation and the link back to the page open beside
  the PDF. If none is open, it makes a "Notes on" page there.
- **Gather on a notes page**, in the PDF's menu, writes all its highlights into an ordinary page,
  under the paper's own chapters, each with its comment and a link back. Use it again later: it
  adds only the new ones and leaves what you wrote alone.

## Find a highlight again

**Highlights** lists them all, from PDFs and from saved pages, by source or the newest first.
**Filter** narrows them by colour, kind, PDF or page, and project, or to those without a card.
Tick several to make cards, copy them or insert them into a page together.

The menu of a PDF there also renames it (its file, its highlights and the links to it follow),
adds it to your references, and moves it to the trash with its highlights. **Undo** brings both
back.

If a PDF's highlights file cannot be read, for instance after two computers changed it at once,
the PDF still opens, the reader says so and writes nothing to that file. Settings → Privacy and
safety → **Vault health** names it too.

## Keep a list of your papers

**References**, in **All views**, is the list of the works you cite: key, authors, year, title,
link and where each is cited. Search it, sort by key, authors, year or title, or show only those
that are **Incomplete** or **Repeated** (the same key, DOI or arXiv number twice).

Click a key for the details. There you can

- copy the citation, the BibTeX, the link or the `[@key]` to write in a page;
- see the pages, decks and pictures that cite it;
- open its PDF;
- change its fields in a form, or its text under **BibTeX**;
- **Rename key…**: you first see which files will change, and the citations in your pages and
  decks follow in one step.

**Undo** takes each change back. A work marked *External* comes from a file KastenFlow does not
change; see [below](#which-files-kastenflow-writes).

## Add a paper

Choose **Add a paper…** in References or in the palette and paste what you have: a DOI, an arXiv
number, a link, BibTeX (several entries come one after the other) or a citation as it stands in a
paper. **Enter by hand** opens the empty form.

**Nothing is looked up online.** A DOI or an arXiv number pasted alone fills only its own field.
The form shows what was found before anything is saved: **Check this** marks a guess, **Missing**
an empty field. A key is suggested and yours to change. If you seem to have the work already, you
can open that one instead.

Other ways to the same form:

- **From a PDF:** after you import one, the notice offers **Add paper…**. Later, choose **Add to
  references…** in the PDF's menu. The form is filled from what the PDF says about itself, and
  the PDF is linked to the reference.
- **From the web:** **Save as paper** in the [browser tab or the extension](captures.md) reads the
  citation tags of the page.
- **From Zotero:** let Better BibTeX export your library to a `.bib` file inside the vault and
  keep it updated. Its works appear here as external ones. Nothing is sent back to Zotero.

## Cite in a page

Type `[@` and a few letters of the author, the title or the key, and choose the paper. `@` alone
finds papers too, among pages, people and dates. **Citation** in the `/` menu and **Insert
citation…** in the palette do the same.

The page keeps plain text, which you can also type yourself:

| You write | What it is |
| --- | --- |
| `[@key]` | A citation, shown as "(Vaswani et al., 2017)" |
| `[@key, p. 4]` | With a page |
| `[see @a; @b]` | Several works, with a word before |
| `[-@key]` | The year alone |

Rest the mouse on a citation for its title, a link and **Copy citation**. Put the cursor in it to edit the
text. `Ctrl+click`, or `Ctrl+Enter` with the cursor in it, opens the reference. A key that is in
none of your files shows in a warning colour.

For slides see [Slides](slides.md), and for papers in LaTeX
[Citations and the bibliography](latex.md#citations-and-the-bibliography).

## Compare papers

**Compare papers…** (in the palette, on Highlights, or in References once two or more are ticked)
makes a page that puts papers side by side.

1. Tick the papers, and the highlights to use as evidence.
2. Name the columns. Question, Method, Evidence, Limitations and Relevance are there to begin
   with.
3. Choose **Create comparison page** for a table or **Create outline** for a heading per paper.

The result is an ordinary page. Every quotation carries its citation and a link back to its
place in the PDF.

**A first draft from AI** is optional. Under **Get a first draft from AI (optional)**, **Show what
would be sent** lists the exact passages, and you untick what should stay here. Nothing goes out
until you press **Ask AI for a draft**. The answer keeps quotations apart from the AI's own words,
and marks a quotation it cannot find in the passages and a key that is not one of the papers sent.
**Put the draft under the table** adds it under a heading that says to check it. It is for you to
check that the cited passage supports each claim.

## Which files KastenFlow writes

The works in References are the entries of all `.bib` files in your vault. KastenFlow writes only
one of them, `sources/references.bib`, which it makes with your first paper. Those works are
*managed*.

Every other `.bib` file is read only. Its works can be cited and copied, and to change one, choose
**Make a managed copy**. When a key is in two files, the managed one counts.

An edit changes only what you changed: comments, macros, spacing and fields KastenFlow does not
know stay as they were.
