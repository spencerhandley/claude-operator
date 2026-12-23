import { createContext, useContext, useSyncExternalStore, type Dispatch } from "react";
import type { Session, SessionState, ReplayManifest } from "../pipeline/session";
import type { ReplayClient } from "../model/replay";
import type { Settings } from "./runtime";
import type { SetupAction, SetupState } from "./setup";

export interface DemoContext {
  session: Session;
  manifest: ReplayManifest | null;
  replay: ReplayClient;
  settings: Settings;
  /** True when a key is set and requests can run live. */
  live: boolean;
  openSettings: () => void;
  go: (view: ViewId) => void;
  /** Complete every step before this one with the recorded answers. */
  catchUp: (to: ViewId) => Promise<void>;
  reset: () => void;
  /** The simulated stages: setup before the working steps, week 7 after them. */
  setup: SetupState;
  dispatch: Dispatch<SetupAction>;
}

export type ViewId =
  | "connect" | "audit" | "company" | "start" | "plan"
  | "history" | "rules" | "promotion" | "trial"
  | "week7" | "next"
  | "calls";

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
