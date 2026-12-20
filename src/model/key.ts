import type { ModelRequest } from "./types";

/**
 * A replay key is the SHA-256 of the parts of a request that decide its
 * answer. Web Crypto exists in browsers and in Node 20+, so the recorder and
 * the app compute the same key with the same code.
 */
export async function requestKey(r: ModelRequest): Promise<string> {
  const canonical = JSON.stringify([r.step, r.model, r.effort, r.system, r.user, r.schemaName, r.sample]);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
