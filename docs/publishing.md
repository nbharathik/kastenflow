# Publish a page

KastenFlow can put a page, a page with its sub-pages, a whole project or a deck on the web,
for anyone who has the link. Everything else stays in your vault.

- [Publish](#publish)
- [What goes out, and what never does](#what-goes-out-and-what-never-does)
- [Where it goes](#where-it-goes)
- [Free GitHub accounts](#free-github-accounts)
- [Update and take back](#update-and-take-back)
- [When something does not work](#when-something-does-not-work)

## Publish

Choose **Publish to the web…** in the menu of a page, a project or a deck. The window shows
the page as others will see it, and beside it the exact list of what goes out: every page,
every picture, the links that become plain text, and what is left out. Nothing is sent until
you press **Publish**.

**With its sub-pages** takes along what is inside the page; for a project it is on at first. You can
leave out any page but the first. A page that went out alone stays alone when you put pages inside it
later, until you choose otherwise. A project that stands inside another one is published by itself.
Search engines are asked not to list a page unless you choose **Let search engines find it**.

A page has no password. Whoever has the link can read it and pass it on.

## What goes out, and what never does

Goes out: the title, icon and cover, the text, and the pictures in it. Drawings, diagrams and
animations go out as still pictures. A deck goes out as pictures of its slides with the text that
can be seen on them; the words are listed beside the preview.

Never goes out:

- a page's tags, properties and dates, and everything else in its frontmatter;
- comments, and HTML that KastenFlow does not draw;
- pages that are locked, and chats and templates;
- a project's journal days, whiteboards, decks and PDFs;
- what an embed shows, when that page is not published;
- the place, time and camera kept inside a photo, and the names of your picture files.

A link to a page that is not published becomes plain text. Its words stay as you wrote them,
so look through that list before you publish.

Published pages run no scripts and load nothing from other sites.

## Where it goes

Pages go to a repository of their own in your GitHub account, never the one your notes are
backed up to. KastenFlow makes it the first time, as a private repository, or takes an empty one
of yours. GitHub Pages shows it at an address like `https://<you>.github.io/<repository>/`.
The front page of that address names nothing that you published.

Sign in as for the [backup](backup.md). A token needs these repository permissions:
**Contents**, **Pages** and, to make the repository, **Administration**, each set to read
and write.

## Free GitHub accounts

GitHub shows pages from a private repository only on a paid plan. On a free account it says
so, and KastenFlow shows you its answer and asks whether the repository may be public. Then
anything you publish can also be read in the repository itself, and in copies that others make
of it. Your notes are not in it either way. A repository that has issues or pull requests, or can
have a wiki or discussions, is left private, since those would become public with it.

## Update and take back

**Published** lists everything that is on the web, when it went out and what changed in the
vault since. It stands in **All views**, at the foot of the sidebar, once something is
published, and **Go to Published** in the palette opens it. Changes never go out by themselves: open the
item, look at the preview and press **Update**. The link stays the same, also when you rename
or move the page.

**Take back** removes the pages and pictures from the site, and the link stops working within
a few minutes. KastenFlow keeps no earlier versions in the repository's history. What it cannot
take back is what others saved or copied, and earlier versions may still be opened on GitHub. To
be sure, delete the repository. A page you move to the trash stays on the web until you take it back.

## When something does not work

- **The link shows "not found" right after publishing.** GitHub needs a minute or two.
- **GitHub did not let this sign-in do it.** The token may be for another repository, or lack
  one of the permissions above. Change it on GitHub under **Settings → Developer settings →
  Personal access tokens**.
- **There is a page at this address already.** Another computer published it. Get the latest of
  your vault first, so that it is in the list here; it is never replaced unseen.
- **The repository is not empty.** KastenFlow only writes into a repository that it made or
  that has nothing in it, so that it can never overwrite something of yours.
