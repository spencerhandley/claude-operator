import type { ViewId } from "./context";

/**
 * The steps in order, which ones are done and which have to come first.
 * Company steps cover all of Fernhill. Job steps belong to the one job the
 * owner picked, so its name and owner stay out of the company-level header.
 */

export interface StepItem {
  id: ViewId;
  title: string;
  sub: string;
}

export const GROUPS: readonly { id: "company" | "job" | "after"; name: string; views: readonly StepItem[] }[] = [
  {
    id: "company",
    name: "Your company",
    views: [
      { id: "connect", title: "Connect your tools", sub: "Claude can look, not touch" },
      { id: "audit", title: "Look around", sub: "Claude sees how you work" },
      { id: "company", title: "Where time goes", sub: "What Claude could take on" },
      { id: "start", title: "Where to start", sub: "One small, safe job" },
    ],
  },
  {
    id: "job",
    name: "First job",
    views: [
      { id: "plan", title: "Set your limits", sub: "You decide what it can do" },
      { id: "history", title: "Past work", sub: "What Claude learns from" },
      { id: "rules", title: "House rules", sub: "Check what Claude learned" },
      { id: "promotion", title: "Is it ready?", sub: "The test, and what to expect" },
      { id: "trial", title: "Trial week", sub: "A first week, with limits" },
      { id: "week7", title: "Monday update", sub: "Seven weeks in" },
    ],
  },
  { id: "after", name: "After that", views: [{ id: "next", title: "What's next", sub: "The next job to hand over" }] },
];

export const ORDER: readonly ViewId[] = GROUPS.flatMap((g) => g.views.map((v) => v.id));
export const stepNumber = (id: ViewId): number => ORDER.indexOf(id) + 1;
export const stepTitle = (id: ViewId): string => GROUPS.flatMap((g) => g.views).find((v) => v.id === id)?.title ?? "AI cost";
export const isView = (id: string): id is ViewId => id === "calls" || (ORDER as readonly string[]).includes(id);

/** What has happened so far, from the simulated setup and the real session. */
export interface Progress {
  connected: boolean;
  audited: boolean;
  accepted: boolean;
  limitsSet: boolean;
  drafted: boolean;
  reviewed: boolean;
  tested: boolean;
  earned: boolean;
  trialRun: boolean;
  refundsSettled: boolean;
  refundsStarted: boolean;
  visited: ReadonlySet<ViewId>;
}

export interface Prerequisite {
  to: ViewId;
  need: string;
  /** The step was open before, until a tool was disconnected. */
  reconnect?: boolean;
}

/** The step that has to happen before this one can show anything true, or null. */
export function prerequisite(view: ViewId, p: Progress): Prerequisite | null {
  // Claude can't keep doing the job without the tools it works in.
  if (p.accepted && !p.connected && GROUPS.some((g) => g.id === "job" && g.views.some((v) => v.id === view))) {
    return { to: "connect", need: "Claude needs your billing, support and staff tools for this job. Connect them again to carry on.", reconnect: true };
  }
  switch (view) {
    case "connect":
    case "calls":
      return null;
    case "audit":
      return p.connected ? null : { to: "connect", need: "Claude can look around once you've connected your billing, support and staff tools." };
    case "company":
    case "start":
      if (!p.connected) return prerequisite("audit", p);
      return p.audited ? null : { to: "audit", need: "Claude fills this in after it looks around your company." };
    case "plan":
      return p.accepted ? null : (prerequisite("start", p) ?? { to: "start", need: "First choose the job Claude starts with." });
    case "history":
    case "rules":
      return p.limitsSet ? null : (prerequisite("plan", p) ?? { to: "plan", need: "Claude starts learning the job once you've set its limits." });
    case "promotion":
      return p.reviewed ? null : (prerequisite("rules", p) ?? { to: "rules", need: "Claude is tested on your house rules, so approve those first." });
    case "trial":
      return p.trialRun || p.earned ? null : (prerequisite("promotion", p) ?? { to: "promotion", need: "Claude has to pass its test before the trial week." });
    case "week7":
      return p.trialRun ? null : (prerequisite("trial", p) ?? { to: "trial", need: "Claude's weekly updates begin after the trial week." });
    case "next":
      if (!p.trialRun) return prerequisite("week7", p);
      return p.audited ? null : prerequisite("start", p);
  }
}

export function stepDone(view: ViewId, p: Progress): boolean {
  switch (view) {
    case "connect": return p.connected;
    case "audit": return p.audited;
    // Reading steps are done once they've been read, or once the next thing has happened.
    case "company": return p.audited && (p.visited.has("company") || p.accepted);
    case "start": return p.accepted;
    case "plan": return p.limitsSet;
    case "history": return p.limitsSet && (p.visited.has("history") || p.drafted);
    case "rules": return p.reviewed;
    case "promotion": return p.tested;
    case "trial": return p.trialRun;
    case "week7": return p.trialRun && p.refundsSettled;
    case "next": return p.refundsStarted;
    case "calls": return false;
  }
}
