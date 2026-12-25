// What a page says of a picture that is on the web and not in the vault.

/** The web address of a picture's link, or null for one in the vault, in the text itself, or that is none. */
export function webAddress(src: string): string | null {
  const link = src.trim();
  const whole = link.startsWith("//") ? `https:${link}` : link;
  if (!/^https?:\/\/[^\s/?#]+/i.test(whole)) return null;
  try {
    return new URL(whole).hostname ? whole : null;
  } catch {
    return null;
  }
}

/** The site an address is on, without `www.`. */
export function siteOf(address: string): string {
  try {
    return new URL(address).hostname.replace(/^www\./i, "");
  } catch {
    return "";
  }
}

/** What to call a picture that is not shown: its description, else its caption. */
export const describe = (alt: string, caption: string): string => alt.trim() || caption.trim() || "Picture from the web";
