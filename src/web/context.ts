import { createContext, useContext, useSyncExternalStore } from "react";
import type { Session, SessionState, ReplayManifest } from "../pipeline/session";
import type { ReplayClient } from "../model/replay";
import type { Settings } from "./runtime";

export interface DemoContext {
  session: Session;
  manifest: ReplayManifest | null;
  replay: ReplayClient;
  settings: Settings;
  /** True when a key is set and requests can run live. */
  live: boolean;
  openSettings: () => void;
  go: (view: ViewId) => void;
}

export type ViewId = "history" | "rules" | "promotion" | "trial" | "calls";

export const Demo = createContext<DemoContext | null>(null);

export function useDemo(): DemoContext & { state: SessionState } {
  const ctx = useContext(Demo);
  if (!ctx) throw new Error("useDemo outside the provider");
  const state = useSyncExternalStore(ctx.session.subscribe, ctx.session.getState);
  return { ...ctx, state };
}

/**
 * Whether the current rules match the recorded run. Without a key, steps
 * after the review can only replay what was recorded, so a different rule
 * set has to wait for a key.
 */
export function useReplayFit(): { matches: boolean; blocked: boolean } {
  const { session, manifest, live } = useDemo();
  const matches = manifest !== null && session.ruleSetKey() === manifest.reviewedRuleSetKey;
  return { matches, blocked: !live && !matches };
}
