// Whether it is KastenFlow that listens: before the token or a clip goes out, a
// fresh random number does, alone. KastenFlow answers with an HMAC-SHA-256 over
// the number and the port, keyed with the hash of the token, which it keeps from
// the pairing. The token itself is never part of the question.

const encoder = new TextEncoder();
const HMAC = { name: "HMAC", hash: "SHA-256" };

const hex = (bytes: Uint8Array): string => Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");

/** A number that was not used before: 32 random bytes, in hex. */
export const newNonce = (): string => hex(crypto.getRandomValues(new Uint8Array(32)));

/** What is signed. The port is part of it, so an answer is good for that address alone. */
const message = (port: number, nonce: string): string => `kastenflow-hello-1 127.0.0.1:${port} ${nonce}`;

/** Whether `proof` is the answer of the KastenFlow that `token` came from. The browser compares it in constant time. */
export async function provesPairing(proof: unknown, token: string, port: number, nonce: string): Promise<boolean> {
  if (typeof proof !== "string" || !/^[0-9a-f]{64}$/.test(proof)) return false;
  const hash = hex(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(token))));
  const key = await crypto.subtle.importKey("raw", encoder.encode(hash), HMAC, false, ["verify"]);
  const given = Uint8Array.from(proof.match(/../g) ?? [], (pair) => parseInt(pair, 16));
  return crypto.subtle.verify("HMAC", key, given, encoder.encode(message(port, nonce)));
}
