// The page's policy says no text may become a script or HTML. Two addresses
// do have to be handed over as scripts: the worker's and the service
// worker's, both files of this very page. This lets those two through and
// nothing else.

interface Policy {
  createScriptURL(address: string): unknown;
}
interface Factory {
  createPolicy(name: string, rules: { createScriptURL: (address: string) => string }): Policy;
}

const allowed = new Set<string>();
let policy: Policy | null = null;

/** `address` as something a worker may be started from. */
export function script(address: string): string {
  const factory = (globalThis as { trustedTypes?: Factory }).trustedTypes;
  const whole = new URL(address, document.baseURI);
  if (whole.origin !== location.origin) throw new Error("not a file of this page");
  if (!factory) return whole.href;
  allowed.add(whole.href);
  policy ??= factory.createPolicy("kasten-viewer", {
    createScriptURL: (given) => {
      if (!allowed.has(given)) throw new TypeError("not a script of this page");
      return given;
    },
  });
  return policy.createScriptURL(whole.href) as string;
}
