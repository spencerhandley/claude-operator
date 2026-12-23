import { useCost, useDemo, useReplayFit } from "./context";
import { gapClosed, TRIAL_BLOCKER } from "./setup";

/** What has to be true before the trial week starts, and what it costs with a key. Two pages can start it. */
export function useTrialStart(): { ready: boolean; gapOpen: boolean; blocked: boolean; cost: string | null; start: () => void } {
  const { session, state, setup } = useDemo();
  const fit = useReplayFit();
  const { replays, liveCost } = useCost();
  const gapOpen = !gapClosed(setup, TRIAL_BLOCKER);
  return {
    ready: !gapOpen && !fit.blocked && state.busy === null,
    gapOpen,
    blocked: fit.blocked,
    cost: fit.matches && replays ? null : liveCost("trial", session.plannedCalls().trial),
    start: () => void session.startTrial(),
  };
}
