// Exactly what will be on the web: every page, every picture, the links that
// become plain text and what is left out. A page is shown beside it when it is
// picked; in a project each page can be left out by hand.

import { Disclosure } from "../../ui/Disclosure";
import { Icon } from "../../ui/Icon";
import { changeOf, goingAway, plural, whyWords } from "./model";
import type { Choices, Ready } from "./use-publish";

const CHANGE = { new: "New", changed: "Changed", same: "" } as const;

interface Props {
  ready: Ready;
  choices: Choices;
  shown: string;
  busy: boolean;
  onShow(address: string): void;
  onChoose(change: Partial<Choices>): void;
}

export function WhatGoesOut({ ready, choices, shown, busy, onShow, onChoose }: Props) {
  const { source, build, item } = ready;
  const leave = (path: string, out: boolean) => onChoose({ skip: out ? [...choices.skip, path] : choices.skip.filter((p) => p !== path) });
  const away = goingAway(build.pages.map((p) => p.page), item);
  const back = source.leftOut.filter((l) => l.why === "skipped");
  const never = source.leftOut.filter((l) => l.why !== "skipped");
  return (
    <>
      <section aria-label="Pages" className="kasten-publish-part">
        <h3>{plural(build.pages.length, "page")}</h3>
        <ul className="kasten-publish-list">
          {build.pages.map(({ path, title, address, page }, i) => (
            <li key={address}>
              <button type="button" className="kasten-publish-page" aria-pressed={address === shown} onClick={() => onShow(address)}>
                <span className="truncate">{title}</span>
                {item && <span className="text-muted">{CHANGE[changeOf(page, item)]}</span>}
              </button>
              {i > 0 && (
                <button type="button" className="kasten-publish-small" disabled={busy} aria-label={`Leave out ${title}`} title="Leave out" onClick={() => leave(path, true)}>
                  <Icon name="close" className="size-3.5" />
                </button>
              )}
            </li>
          ))}
          {back.map((left) => (
            <li key={left.path}>
              <span className="kasten-publish-page is-out truncate">{left.title}</span>
              <button type="button" className="kasten-publish-small" disabled={busy} aria-label={`Put ${left.title} back in`} title="Put back in" onClick={() => leave(left.path, false)}>
                <Icon name="plus" className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
        {away.length > 0 && <p className="text-muted">Goes off the web: {away.map((p) => p.title).join(", ")}</p>}
      </section>
      {build.pictures.length > 0 && (
        <Disclosure title={plural(build.pictures.length, "picture")}>
          <ul className="kasten-publish-lines">
            {build.pictures.map((picture) => (
              <li key={picture.file}>
                {picture.from.split("/").pop()} <span className="text-muted">on {picture.on.join(", ")}</span>
              </li>
            ))}
          </ul>
          <p className="text-muted">Their own names stay here, and so do the place, time and camera a photo holds.</p>
        </Disclosure>
      )}
      {build.slides.length > 0 && (
        <Disclosure title={`The words on ${plural(build.slides.length, "slide")}`}>
          <ul className="kasten-publish-lines">
            {build.slides.map((slide) => (
              <li key={slide.number}>
                {slide.text.join(" · ")} <span className="text-muted">on slide {slide.number}</span>
              </li>
            ))}
          </ul>
          <p className="text-muted">They go out as text too, for search and for people who cannot see the pictures.</p>
        </Disclosure>
      )}
      {build.plain.length > 0 && (
        <Disclosure title={`${plural(build.plain.length, "link")} will be plain text`}>
          <ul className="kasten-publish-lines">
            {build.plain.map((link, i) => (
              <li key={i}>
                {link.words} <span className="text-muted">on {link.page}</span>
              </li>
            ))}
          </ul>
          <p className="text-muted">They lead to pages that are not published. The words stay, as you wrote them.</p>
        </Disclosure>
      )}
      {build.dropped.length + never.length > 0 && (
        <Disclosure title={`${build.dropped.length + never.length} left out`}>
          <ul className="kasten-publish-lines">
            {build.dropped.map((d, i) => (
              <li key={i}>
                {d.what} <span className="text-muted">on {d.page}</span>
              </li>
            ))}
            {never.map((left) => (
              <li key={left.path}>
                {left.title} <span className="text-muted">{whyWords(left)}</span>
              </li>
            ))}
          </ul>
        </Disclosure>
      )}
    </>
  );
}
