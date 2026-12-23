import { useDemo, useReplayFit } from "./context";
import { usd } from "./format";
import { gapClosed, TRIAL_BLOCKER } from "./setup";

/** What has to be true before the trial week starts, and what it costs with a key. Two pages can start it. */
export function useTrialStart(): { ready: boolean; gapOpen: boolean; blocked: boolean; cost: string | null; start: () => void } {
  const { session, state, setup, live, replay } = useDemo();
  const fit = useReplayFit();
  const each = replay.averageCostUsd("trial", state.config.model);
  const gapOpen = !gapClosed(setup, TRIAL_BLOCKER);
  return {
    ready: !gapOpen && !fit.blocked && state.busy === null,
    gapOpen,
    blocked: fit.blocked,
    cost: live && !fit.matches && each !== null ? `Costs about ${usd(each * session.plannedCalls().trial)} on your API key.` : null,
    start: () => void session.startTrial(),
  };
}
