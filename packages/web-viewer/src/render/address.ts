// Which web addresses a page may link to. Everything else a link may hold,
// `javascript:` first of all, is not an address here: it reads as text.

const FOLLOWED = new Set(["http:", "https:", "mailto:", "tel:"]);

/** Whether `href` names a scheme (`x:`) or a host (`//x`), once the characters a browser ignores are gone. */
export const isAbsolute = (href: string): boolean => /^(?:[a-z][a-z0-9+.-]*:|[\\/]{2})/i.test(bare(href));

/** `href` as a browser reads it: no control characters or spaces in front, no line breaks or tabs inside. */
// eslint-disable-next-line no-control-regex -- these are exactly the characters a browser drops from an address
const bare = (href: string): string => href.replace(/^[\u0000-\u0020]+|[\u0000-\u0020]+$/g, "").replace(/[\t\n\r]/g, "");

/** `href` written out in full when it is a web, mail or phone address; null for anything else. */
export function webAddress(href: string): string | null {
  const text = bare(href);
  if (!isAbsolute(text)) return null;
  try {
    const url = new URL(text, "https://example.invalid");
    if (!FOLLOWED.has(url.protocol)) return null;
    // A name and password in front of the host only ever hide where a link goes.
    if (url.username || url.password) return null;
    return url.href;
  } catch {
    return null;
  }
}

/** The site of a web address, without `www.`; "" for a mail or phone address. */
export function siteOf(href: string): string {
  try {
    return new URL(href).hostname.replace(/^www\./i, "");
  } catch {
    return "";
  }
}

const isParent = (part: string) => part === "..";

/** `src`, written in the note at `from`, as a path in the vault; null when it leaves the vault or is no plain path. */
export function vaultPath(from: string, src: string): string | null {
  const [path = ""] = bare(src).split(/[?#]/);
  if (!path) return null;
  let plain: string;
  try {
    plain = decodeURIComponent(path);
  } catch {
    plain = path;
  }
  // eslint-disable-next-line no-control-regex -- a control character is never part of a path
  if (/[\\\u0000-\u001f]/.test(plain)) return null;
  const parts = plain.startsWith("/") ? [] : from.split("/").slice(0, -1);
  for (const part of plain.split("/")) {
    if (part === "" || part === ".") continue;
    if (isParent(part)) {
      if (parts.length === 0) return null;
      parts.pop();
    } else parts.push(part);
  }
  return parts.join("/") || null;
}
