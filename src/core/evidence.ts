import type { HouseRule } from "./types";

/** Each drafted rule must point at enough past cases to be checked. */
export const MIN_CITED_CASES = 3;

export interface RuleEvidence {
  ruleId: string;
  cited: number;
  /** Cited ids that are not in the training slice (invented or sealed). */
  outsideTraining: string[];
  enoughCited: boolean;
}

/**
 * Check a drafted rule's citations against the cases the rule writer was
 * allowed to see. A citation outside that set is either made up or a leak
 * from the sealed slice; either way the owner sees a warning on that rule.
 */
export function checkEvidence(rule: HouseRule, trainingIds: ReadonlySet<string>): RuleEvidence {
  const unique = [...new Set(rule.citedCaseIds)];
  const outsideTraining = unique.filter((id) => !trainingIds.has(id));
  return {
    ruleId: rule.id,
    cited: unique.length,
    outsideTraining,
    enoughCited: unique.length - outsideTraining.length >= MIN_CITED_CASES,
  };
}

export function evidenceIsClean(e: RuleEvidence): boolean {
  return e.enoughCited && e.outsideTraining.length === 0;
}

/** A short, stable fingerprint of a rule set, used to tell whether the rules still match the recorded run. */
export function ruleSetKey(rules: readonly HouseRule[]): string {
  return rules.map((r) => `${r.id}|${r.when}|${r.then}`).join("\n");
}
