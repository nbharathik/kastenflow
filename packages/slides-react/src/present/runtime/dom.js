// Two small helpers of the tools of a show (chrome.js and toolbar.js). No imports: the exported page pastes this file in.

/** An element with a class, and words in it when they are given. */
export function make(doc, tag, className, text) {
  const node = doc.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** Whether what is typed goes into this element: a field, or a text that can be edited. */
export const typingIn = (element) => Boolean(element) && (element.isContentEditable === true || /^(input|textarea|select)$/i.test(element.tagName ?? ""));
