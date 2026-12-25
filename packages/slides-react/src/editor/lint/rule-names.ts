// What each check looks at, in words. Rules go by a short name between programs (an agent, a copied report); people read these.

const WORDS: Record<string, string> = {
  "broken-link": "links between slides",
  contrast: "contrast",
  "empty-placeholder": "empty places",
  "empty-text-box": "empty text boxes",
  "font-missing": "fonts",
  margin: "margins",
  "media-url": "addresses of videos",
  "min-font": "small text",
  "missing-alt": "descriptions of pictures",
  "missing-image": "missing pictures",
  "missing-page": "missing pages",
  "near-miss-align": "alignment",
  "needs-poster": "posters",
  "off-slide": "things off the slide",
  overlap: "things that overlap",
  "pptx-unsafe": "PowerPoint",
  "step-orphan": "steps",
  "text-overflow": "text that does not fit",
  unreachable: "web addresses",
  "unresolved-citation": "citations",
  "word-count": "slides with much text",
};

export const ruleWords = (rule: string): string => WORDS[rule] ?? rule.replaceAll("-", " ");
