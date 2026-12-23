import { ReplayClient, ReplayFirstClient, type ReplayBundle } from "../model/replay";
import type { ModelClient, ModelId } from "../model/types";
import type { ReplayManifest } from "../pipeline/session";

/**
 * Browser wiring: load the recorded runs, and pick a model client from the
 * reviewer's settings. Nothing else in the app knows where answers come from.
 */

export interface Settings {
  apiKey: string;
  model: ModelId;
  /** With a key: reuse a recorded answer when the request is identical. */
  reuseRecorded: boolean;
}

const KEY_STORAGE = "operator-demo.anthropic-key";

export function loadSettings(defaultModel: ModelId): Settings {
  return { apiKey: sessionStorage.getItem(KEY_STORAGE) ?? "", model: defaultModel, reuseRecorded: true };
}

/** The key stays in this tab's sessionStorage and is sent only to api.anthropic.com. */
export function saveKey(key: string): void {
  if (key) sessionStorage.setItem(KEY_STORAGE, key);
  else sessionStorage.removeItem(KEY_STORAGE);
}

/** Fetch a JSON file, or null if it is missing. Static hosts often answer a missing path with index.html. */
async function getJson<T>(path: string): Promise<T | null> {
  const res = await fetch(`${import.meta.env.BASE_URL}${path}`);
  if (!res.ok || !(res.headers.get("content-type") ?? "").includes("json")) return null;
  return (await res.json()) as T;
}

export async function loadReplay(): Promise<{ replay: ReplayClient; manifest: ReplayManifest | null }> {
  const replay = new ReplayClient();
  const manifest = await getJson<ReplayManifest>("replay/manifest.json");
  if (!manifest) return { replay, manifest: null };
  const bundles = await Promise.all(manifest.bundles.map((file) => getJson<ReplayBundle>(`replay/${file}`)));
  bundles.forEach((b, i) => {
    if (!b) throw new Error(`replay/${manifest.bundles[i]} is listed in the manifest but missing`);
    replay.add(b);
  });
  return { replay, manifest };
}

/** The SDK loads with the first live call, so a replay-only visit never downloads it. */
export function buildClient(replay: ReplayClient, { apiKey, reuseRecorded }: Settings): ModelClient {
  if (!apiKey) return replay;
  const live: ModelClient = {
    kind: "anthropic",
    async call(request) {
      const { AnthropicClient } = await import("../model/anthropic");
      return new AnthropicClient(apiKey, { browser: true }).call(request);
    },
  };
  return reuseRecorded ? new ReplayFirstClient(replay, live) : live;
}
