// A page's tree drawn on the screen. Every text goes in as text; there is no
// way here for HTML to get in.

import { createContext, Fragment, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

import { isDay, noon } from "../../core/dates";
import { leadsTo, pageLanguage, type Block, type Footnote, type Inline, type Item, type Page, type Target } from "../../render/index";
import { useApp } from "../context";
import { Icon } from "../parts";
import type { Route } from "../routes";
import { EmbedView } from "./Embed";
import { Formula } from "./Formula";
import { Figure, PictureView } from "./Picture";

interface Here {
  /** The note this page is, to go to a heading of it. */
  path: string;
  /** How deep this page is shown inside others. */
  depth: number;
  footnotes: readonly Footnote[];
}
export const HereContext = createContext<Here>({ path: "", depth: 0, footnotes: [] });

/** Blocks drawn at once; a page of a megabyte grows while it is read. */
const FIRST = 60;
const STEP = 240;

export function PageView({ page, path, depth = 0, whole = false, language }: { page: Page; path: string; depth?: number; whole?: boolean; language?: string }) {
  const [most, setMost] = useState(whole ? Infinity : FIRST);
  const more = page.blocks.length > most;
  useEffect(() => {
    if (!more) return;
    // The rest comes in the pauses between frames, so opening and scrolling stay smooth.
    const idle = typeof requestIdleCallback === "function" ? requestIdleCallback(() => setMost((n) => n + STEP), { timeout: 400 }) : setTimeout(() => setMost((n) => n + STEP), 30);
    return () => (typeof cancelIdleCallback === "function" ? cancelIdleCallback(idle as number) : clearTimeout(idle));
  }, [more, most]);
  const found = useMemo(() => language || pageLanguage(page), [language, page]);
  const here = useMemo(() => ({ path, depth, footnotes: page.footnotes }), [path, depth, page.footnotes]);
  return (
    <HereContext.Provider value={here}>
      <div className="page" lang={found} data-growing={more || undefined}>
        <Blocks blocks={more ? page.blocks.slice(0, most) : page.blocks} />
        {!more && page.footnotes.length > 0 && (
          <section className="footnotes" aria-label="Footnotes">
            <ol>
              {page.footnotes.map((note) => (
                <li key={note.id} value={note.n}>
                  <Blocks blocks={note.children} />
                </li>
              ))}
            </ol>
          </section>
        )}
      </div>
    </HereContext.Provider>
  );
}

const Blocks = ({ blocks }: { blocks: readonly Block[] }) => blocks.map((block, i) => <BlockView key={i} block={block} />);

function BlockView({ block }: { block: Block }): ReactNode {
  switch (block.type) {
    case "paragraph":
      return <p>{block.children.length > 0 ? <Inlines nodes={block.children} /> : <br />}</p>;
    case "heading": {
      const Tag = `h${block.level}` as const;
      return (
        <Tag data-heading={block.text.toLowerCase()} tabIndex={-1}>
          <Inlines nodes={block.children} />
        </Tag>
      );
    }
    case "list": {
      const items = block.items.map((item, i) => <ItemView key={i} item={item} loose={block.loose} />);
      return block.ordered ? <ol start={block.start}>{items}</ol> : <ul className={block.items.some((item) => item.checked !== undefined) ? "todos" : undefined}>{items}</ul>;
    }
    case "quote":
      return (
        <blockquote>
          <Blocks blocks={block.children} />
        </blockquote>
      );
    case "callout": {
      const head = (
        <>
          <span className="callout-icon" aria-hidden="true">
            {block.callout.icon}
          </span>
          {block.title.length > 0 ? <span className="callout-name"><Inlines nodes={block.title} /></span> : <span className={block.fold ? "callout-name" : "unseen"}>{block.callout.label}</span>}
        </>
      );
      const name = `callout tone-${block.callout.tone}${block.title.length > 0 || block.fold ? "" : " untitled"}`;
      if (!block.fold) {
        return (
          <aside className={name}>
            <div className="callout-head">{head}</div>
            <Blocks blocks={block.children} />
          </aside>
        );
      }
      return (
        <details className={name} open={block.fold === "open"}>
          <summary className="callout-head">{head}</summary>
          <Blocks blocks={block.children} />
        </details>
      );
    }
    case "toggle":
      return (
        <details className="toggle" open={block.open}>
          <summary>{block.summary.length > 0 ? <Inlines nodes={block.summary} /> : "Toggle"}</summary>
          <Blocks blocks={block.children} />
        </details>
      );
    case "columns":
      return (
        <div className="columns">
          {block.columns.map((column, i) => (
            <div key={i} className="column" style={block.widths[i] ? { flexGrow: block.widths[i] } : undefined}>
              <Blocks blocks={column} />
            </div>
          ))}
        </div>
      );
    case "code":
      return <Code text={block.text} lang={block.lang} />;
    case "math":
      return <Formula tex={block.tex} display />;
    case "rule":
      return <hr />;
    case "table":
      return (
        <div className="table" tabIndex={0} role="region" aria-label="Table">
          <table>
            <thead>
              <tr>
                {block.head.map((cell, i) => (
                  <th key={i} className={block.align[i] ? `to-${block.align[i]}` : undefined}>
                    <Inlines nodes={cell} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, r) => (
                <tr key={r}>
                  {row.map((cell, i) => (
                    <td key={i} className={block.align[i] ? `to-${block.align[i]}` : undefined}>
                      <Inlines nodes={cell} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    case "page":
      return (
        <p className="page-link">
          <Mention target={block.target} label={block.label} />
        </p>
      );
    case "embed":
      return <EmbedView target={block.target} heading={block.heading} label={block.label} />;
    case "bookmark":
      return (
        <a className="bookmark" href={block.href} target="_blank" rel="noopener noreferrer">
          <span className="bookmark-title">{block.title}</span>
          <span className="bookmark-site">{block.site}</span>
        </a>
      );
    case "figure":
      return <Figure picture={block.picture} alt={block.alt} caption={block.caption} scale={block.scale} />;
    case "raw":
      return <Raw text={block.text} />;
  }
}

/** HTML the app does not draw. A comment is a note to oneself, kept out of the way. */
function Raw({ text }: { text: string }) {
  if (/^<!--[\s\S]*-->$/.test(text.trim())) {
    return (
      <details className="hidden-text">
        <summary>Hidden comment</summary>
        <pre className="raw">{text.trim().slice(4, -3).trim()}</pre>
      </details>
    );
  }
  return <pre className="raw">{text}</pre>;
}

function ItemView({ item, loose }: { item: Item; loose: boolean }) {
  const [first, ...rest] = item.children;
  const inner =
    !loose && first?.type === "paragraph" ? (
      <>
        <Inlines nodes={first.children} />
        <Blocks blocks={rest} />
      </>
    ) : (
      <Blocks blocks={item.children} />
    );
  if (item.checked === undefined) return <li>{inner}</li>;
  return (
    <li className={`todo${item.checked ? " done" : ""}`}>
      <span className="box" role="img" aria-label={item.checked ? "Done" : "To do"}>
        {item.checked && <Icon name="check" />}
      </span>
      <div>{inner}</div>
    </li>
  );
}

function Code({ text, lang }: { text: string; lang: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="code">
      <div className="code-bar">
        <span>{lang}</span>
        <button
          type="button"
          onClick={() => {
            navigator.clipboard.writeText(text).then(
              () => {
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              },
              () => undefined,
            );
          }}
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre tabIndex={0}>
        <code>{text}</code>
      </pre>
    </div>
  );
}

export function Inlines({ nodes }: { nodes: readonly Inline[] }) {
  return nodes.map((node, i) => <InlineView key={i} node={node} />);
}

function InlineView({ node }: { node: Inline }): ReactNode {
  switch (node.type) {
    case "text":
      return <Fragment>{node.text}</Fragment>;
    case "strong":
    case "em":
    case "del":
    case "u": {
      const Tag = node.type;
      return (
        <Tag>
          <Inlines nodes={node.children} />
        </Tag>
      );
    }
    case "color":
      return (
        <span className={`${node.on === "text" ? "ink" : "mark"}-${node.color}`}>
          <Inlines nodes={node.children} />
        </span>
      );
    case "code":
      return <code>{node.text}</code>;
    case "math":
      return <Formula tex={node.tex} display={false} />;
    case "break":
      return <br />;
    case "link":
      return (
        <TargetLink target={node.target} className="link" title={node.title}>
          <Inlines nodes={node.children} />
        </TargetLink>
      );
    case "mention":
      return <Mention target={node.target} label={node.label} />;
    case "picture":
      return <PictureView picture={node.picture} alt={node.alt} />;
    case "footnote":
      return <FootnoteMark id={node.id} n={node.n} />;
    case "cite":
      return (
        <span className="cite" title={node.works.map((work) => work.title ?? work.key).join("\n")}>
          {node.label}
        </span>
      );
    case "raw":
      return <span className="raw">{node.text}</span>;
  }
}

/** Where a target leads in this app; null when it leads nowhere a person can go. */
export function routeOf(to: Target, here: string): Route | null {
  const target = leadsTo(to);
  switch (target.to) {
    case "note": {
      const day = /^journal\/\d{4}\/(\d{4}-\d\d-\d\d)\.md$/.exec(target.path)?.[1];
      if (day && isDay(day) && !target.heading) return { at: "day", id: day };
      return { at: "note", id: target.path, ...(target.heading ? { heading: target.heading } : {}) };
    }
    case "heading":
      return here ? { at: "note", id: here, heading: target.heading } : null;
    case "file":
      return { at: "file", id: target.path };
    case "tag":
      return { at: "tag", id: target.tag };
    default:
      return null;
  }
}

export function TargetLink({ target, className, title, children }: { target: Target; className: string; title?: string; children: ReactNode }) {
  const { nav } = useApp();
  const { path } = useContext(HereContext);
  const [asking, setAsking] = useState(false);
  if (target.to === "web") {
    return (
      <a className={className} href={target.href} title={title} target="_blank" rel="noopener noreferrer">
        {children}
      </a>
    );
  }
  if (target.to === "choice") {
    return (
      <span className="choice">
        <button type="button" className={className} aria-expanded={asking} onClick={() => setAsking(!asking)}>
          {children}
        </button>
        {asking && (
          <span className="choices" role="group" aria-label={`Pages named ${target.title}`}>
            {target.choices.map((choice) => (
              <button key={choice.path} type="button" onClick={() => nav.go({ at: "note", id: choice.path })}>
                {choice.title} <small>{choice.path.split("/").slice(0, -1).join(" / ")}</small>
              </button>
            ))}
          </span>
        )}
      </span>
    );
  }
  const route = routeOf(target, path);
  // A part of the app's Home is no page that is missing: it is drawn on the computer, and here it is its name.
  if (!route && target.to === "view") return <span className={className}>{children}</span>;
  if (!route) {
    return (
      <span className={`${className} nowhere`} title="There is no page with this name yet">
        {children}
      </span>
    );
  }
  const step = () => {
    const same = route.at === "note" && route.id === path && route.heading;
    if (same) toHeading(route.heading!);
    else nav.go(route);
  };
  return (
    <button type="button" role="link" className={className} title={title} onClick={step}>
      {children}
    </button>
  );
}

/** Scrolls the note on top to one of its headings, opening the folds it lies in. */
export function toHeading(heading: string, root: ParentNode = document): boolean {
  const wanted = heading.trim().toLowerCase();
  const found = [...root.querySelectorAll<HTMLElement>(".layer:not([inert]) [data-heading]")].find((element) => element.dataset.heading === wanted);
  if (!found) return false;
  for (let fold = found.closest("details"); fold; fold = fold.parentElement?.closest("details") ?? null) fold.open = true;
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  found.scrollIntoView({ block: "start", behavior: calm ? "auto" : "smooth" });
  found.focus({ preventScroll: true });
  return true;
}

function Mention({ target, label }: { target: Target; label: string }) {
  // A part of the app's Home named in a sentence leads nowhere here.
  if (target.to === "view") return label;
  const icon = target.to === "file" ? FILE_ICONS[target.kind] : target.to === "tag" ? "tag" : null;
  const emoji = target.to === "note" && target.icon && !target.icon.startsWith("icon:") && !/[A-Za-z0-9/.]/.test(target.icon) ? target.icon : "";
  return (
    <TargetLink target={target} className="mention">
      {icon ? <Icon name={icon} /> : emoji ? <span className="mention-emoji" aria-hidden="true">{emoji}</span> : null}
      {isDay(label) ? <time dateTime={label}>{noon(label).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</time> : label}
    </TargetLink>
  );
}

export const FILE_ICONS = { deck: "present", board: "board", diagram: "diagram", database: "tag", pdf: "book", picture: "image", latex: "page", other: "attach" } as const;

function FootnoteMark({ id, n }: { id: string; n: number }) {
  const { footnotes } = useContext(HereContext);
  const [open, setOpen] = useState(false);
  const note = footnotes.find((one) => one.id === id);
  if (!note) return <sup>[{id}]</sup>;
  return (
    <>
      <sup>
        <button type="button" className="footnote" aria-expanded={open} aria-label={`Footnote ${n}`} onClick={() => setOpen(!open)}>
          {n}
        </button>
      </sup>
      {open && (
        <span className="footnote-text" role="note">
          {note.children.map((block, i) => (block.type === "paragraph" ? <span key={i}><Inlines nodes={block.children} /> </span> : <span key={i}>See the end of the page.</span>))}
        </span>
      )}
    </>
  );
}
