// The style sheet of an exported page: the app's page, written out for the class names of `pageToHtml`. The web page and the paper
// share everything but what only a screen can do (scroll) or only paper has (page breaks).

import { COLOR_NAMES, declared, type Theme } from "./palette";

const FONT = `"Inter Variable",Inter,ui-sans-serif,-apple-system,BlinkMacSystemFont,"Segoe UI Variable Text","Segoe UI",Helvetica,"Apple Color Emoji",Arial,sans-serif,"Segoe UI Emoji","Segoe UI Symbol","Noto Color Emoji"`;
const MONO = `ui-monospace,"SFMono-Regular","JetBrains Mono",Menlo,Consolas,"Liberation Mono",monospace`;

const ROOT = ":root,:host";

/** The token of a colour of text. */
const ink = (name: string): string => `--text-${name}`;
const COLORS = COLOR_NAMES.map((c) => `.color-${c}{color:var(${ink(c)})}.background-${c}{background:var(--highlight-${c})}.callout-${c}{background:var(--tone-${c})}`).join("\n");

const PAGE = `
*,*::before,*::after{box-sizing:border-box}
html,body{margin:0;padding:0;background:var(--canvas)}
.set{background:var(--canvas);color:var(--ink);font:400 15px/1.55 ${FONT};font-feature-settings:"cv11","ss01";overflow-wrap:break-word;-webkit-font-smoothing:antialiased;-webkit-text-size-adjust:100%;-webkit-print-color-adjust:exact;print-color-adjust:exact}
:where(h1,h2,h3,h4,h5,h6,p,ul,ol,dl,dd,blockquote,figure,pre,table){margin:0;padding:0}
.doc>*+*,.body>*+*,li>*+*,blockquote>*+*,details>*+*,.callout>*+*,.column>*+*{margin-top:7px}

.head{margin-bottom:22px}
.head-icon{font-size:40px;line-height:1.2;margin-bottom:6px}
.set .title{font-size:30px;font-weight:700;line-height:1.2;letter-spacing:-.02em;overflow-wrap:anywhere}
.set .facts{margin-top:12px;font-size:12px;line-height:1.5;color:var(--muted)}
.facts>div{display:flex;gap:12px;padding:2px 0}
.facts dt{flex:none;width:120px;color:var(--faint)}
.facts dd{min-width:0;overflow-wrap:anywhere}

.body :is(h1,h2,h3,h4,h5,h6){font-weight:600;line-height:1.3;letter-spacing:-.01em;scroll-margin-top:12px}
.set .body h1{font-size:24px;margin-top:1.4em}
.set .body h2{font-size:20px;margin-top:1.1em}
.set .body h3{font-size:17px;margin-top:1em}
.set .body :is(h4,h5,h6){font-size:15px;line-height:1.5;letter-spacing:0;margin-top:.8em}
.set .body>:first-child,.set .column>:first-child,.set .callout>:first-child,.set blockquote>:first-child,.set li>:first-child{margin-top:0}
strong{font-weight:600}
u{text-underline-offset:2px}
a{color:inherit;text-decoration:underline;text-decoration-color:var(--faint);text-underline-offset:2px}
.mention{font-weight:500}
a.mention{text-decoration-color:var(--strong)}
sup{font-size:.72em;line-height:0;vertical-align:super}
sup a{color:var(--accent);font-weight:500;text-decoration:none;padding:0 1px}
[class^="background-"]{border-radius:2px;padding:1px 0}

.set :is(ul,ol){padding-left:24px}
.set ul{list-style:disc}
.set ol{list-style:decimal}
.set li{padding:2px 0}
.set li>:is(ul,ol){margin-top:2px}
.set li::marker{color:var(--muted)}
.set li.task{position:relative;list-style:none}
.task>input{appearance:none;-webkit-appearance:none;position:absolute;top:6px;left:-22px;width:15px;height:15px;margin:0;border:1.5px solid var(--ink);border-radius:3px;background:transparent}
.task>input:checked{background:var(--ink)}
.task>input:checked::after{content:"";position:absolute;left:3px;top:0;width:5px;height:8px;border:solid var(--canvas);border-width:0 2px 2px 0;transform:rotate(45deg)}
.task:has(>input:checked){color:var(--muted)}
.task:has(>input:checked) li:not(.task){color:var(--ink)}

.set blockquote{padding:3px 2px 3px 14px;border-left:3px solid var(--ink)}
.set hr{height:1px;margin:14px 0;border:0;background:var(--strong)}
.set .callout{margin:10px 0;padding:14px 16px 14px 44px;border-radius:4px}
.callout-title{position:relative;font-weight:600}
.callout-icon{position:absolute;left:-32px;width:24px;font-size:18px;line-height:23px;text-align:center}
details>summary{list-style:none;cursor:pointer}
details>summary::-webkit-details-marker{display:none}
.toggle{padding-left:22px}
.toggle>summary{position:relative;font-weight:inherit}
.toggle>summary::before{content:"";position:absolute;left:-17px;top:7px;border:solid transparent;border-width:5px 0 5px 8px;border-left-color:var(--ink)}
.toggle[open]>summary::before{transform:rotate(90deg)}
details.callout>summary::after{content:"";display:inline-block;margin-left:8px;border:solid transparent;border-width:4px 0 4px 6px;border-left-color:var(--muted)}
details.callout[open]>summary::after{transform:rotate(90deg)}

.columns{display:flex;gap:28px}
.column{flex:1 1 0;min-width:0}

.set .table{margin:10px 0}
.table table{border-collapse:collapse;min-width:100%;font-size:14px;line-height:1.5;font-variant-numeric:tabular-nums}
.table :is(th,td){padding:7px 9px;border:0 solid var(--line);border-bottom-width:1px;text-align:left;vertical-align:top}
.table :is(th,td)+:is(th,td){border-left-width:1px}
.table th{color:var(--muted);font-weight:500}
.table .align-right{text-align:right}
.table .align-center{text-align:center}

code,pre{font-family:${MONO}}
:not(pre)>code{padding:.15em .35em;border-radius:4px;background:var(--codewell);color:var(--code);font-size:85%;overflow-wrap:anywhere}
.set pre{margin:10px 0;padding:14px 16px;border-radius:4px;background:var(--panel);font-size:12.75px;line-height:1.5;tab-size:4}
.set pre[data-lang]::before{content:attr(data-lang);display:block;margin-bottom:6px;color:var(--faint);font-size:12px;font-family:${FONT}}
.raw{color:var(--faint)}
.set pre.raw{white-space:pre-wrap;overflow-wrap:anywhere}
.cm-code-tag,.cm-code-keyword{color:var(--accent)}
.cm-code-keyword,.cm-code-def{font-weight:600}
.cm-code-attr{color:var(${ink("purple")})}
.cm-code-string,.cm-code-number{color:var(${ink("green")})}
.cm-code-value,.cm-code-comment{color:var(--faint)}
.cm-code-comment{font-style:italic}

div.math{margin:10px 0;text-align:center}
.math .katex-display{margin:0}

img{max-width:100%;height:auto;border-radius:4px;vertical-align:middle}
.set figure{margin:12px 0;text-align:center}
.set figure img{display:block;margin:0 auto}
figcaption{margin-top:6px;color:var(--faint);font-size:12px}
.picture{color:var(--muted)}
.set .bookmark{margin:10px 0;border:1px solid var(--line);border-radius:6px}
.bookmark>a,.bookmark>span{display:block;padding:10px 14px;font-weight:600;text-decoration:none}
.site{display:block;margin-top:2px;color:var(--faint);font-size:12px;font-weight:400}

.set :is(.footnotes,.comments){margin-top:32px;padding-top:12px;border-top:1px solid var(--line);color:var(--muted);font-size:12px}
.set .comments h2{font-size:12px;font-weight:600;line-height:1.5;margin-bottom:4px}
.set .comments li{padding:4px 0}
.quoted{color:var(--ink)}
.by{color:var(--faint)}
.comment-ref a{border-radius:3px;background:var(--highlight-yellow);color:var(--ink);padding:0 4px}
:target{outline:2px solid var(--accent);outline-offset:3px;border-radius:2px}
`;

const WEB = `
.set{min-height:100vh;padding:56px 24px 96px}
.doc,.contents,.steps{max-width:708px;margin:0 auto}
.set pre,.table,div.math{overflow-x:auto}
div.math{overflow-y:hidden;padding:2px 0}
a:hover{text-decoration-color:var(--ink)}
a:focus-visible,summary:focus-visible{outline:2px solid var(--accent);outline-offset:2px;border-radius:2px}
@media (max-width:600px){.set{padding:28px 18px 64px}.columns{flex-direction:column;gap:7px}.set .title{font-size:26px}}
`;

/** What makes a page fit for paper, inside `@media print` for the web page and everywhere for the paper's own. */
const PAPER = `
.set{min-height:0;padding:0}
.doc,.contents{max-width:none}
.doc+.doc,.contents+.doc{break-before:page}
.steps,.back{display:none}
a{text-decoration-color:var(--strong)}
:target{outline:none}
summary{cursor:auto}
details::details-content{content-visibility:visible;height:auto}
.set pre,.table,div.math{overflow:visible}
.set pre{white-space:pre-wrap;overflow-wrap:anywhere;box-decoration-break:clone;-webkit-box-decoration-break:clone}
.set p,.set li,.set blockquote{orphans:2;widows:2}
.set :is(h1,h2,h3,h4,h5,h6),summary,.callout-title{break-after:avoid;break-inside:avoid}
figure,img,tr,div.math,.bookmark,.head,.facts>div,.comments li{break-inside:avoid}
.columns{break-inside:auto}
.fit{font-size:calc(var(--fit)*1em)}
.table a{overflow-wrap:anywhere}
thead{display:table-header-group}
img{max-height:860px;object-fit:contain}
.columns:has(.column:nth-child(4)){gap:16px}
.table:has(th:nth-child(6)) table{font-size:12px}
.table:has(th:nth-child(6)) :is(th,td){padding:5px 6px}
.table:has(th:nth-child(9)) table{font-size:10px}
.table:has(th:nth-child(9)) :is(th,td){padding:4px}
.table:has(th:nth-child(13)) table{font-size:8px}
.table:has(th:nth-child(13)) :is(th,td){padding:3px}
`;

const CONTENTS = `
.contents ul{list-style:none;padding:0}
.set .contents{font-size:15px}
.set .contents li{padding:3px 0}
.set .contents li ul{padding-left:20px;margin-top:3px}
.contents a{text-decoration:none}
.contents a:hover{text-decoration:underline}
.contents h1{margin-bottom:18px}
.steps{display:flex;flex-wrap:wrap;gap:8px 20px;color:var(--faint);font-size:12px}
.steps a{text-decoration:none}
.steps a:hover{color:var(--ink);text-decoration:underline}
.set .steps.top{margin-bottom:28px}
.set .steps.end{justify-content:space-between;margin-top:48px;padding-top:12px;border-top:1px solid var(--line)}
`;

export function pageCss(theme: Theme, kind: "web" | "paper"): string {
  const rules = [`${ROOT}{${declared(theme)}}`, PAGE, COLORS, CONTENTS];
  if (kind === "paper") return [...rules, PAPER].join("\n");
  // On paper a dark page is a light one: nobody prints a black sheet.
  return [...rules, WEB, `@media print{\n${ROOT}{${declared("light")}}\n${PAPER}@page{margin:18mm}\n}`].join("\n");
}
