import { K_FOR_TIER, decidePromotion, liveCheck, demotion, promotionStats, type AreaPolicy, type Demotion, type LiveCheck, type PromotionOutcome } from "../core/ladder";
import { gradeCase, isCorrect, type CaseResult } from "../core/grading";
import { checkEvidence, ruleSetKey, type RuleEvidence } from "../core/evidence";
import type { ActionCode, HouseRule, Label, LabeledCase, PaymentCase, ReviewedRule, RuleVerdict } from "../core/types";
import { COMPANY, generateFernhill, HISTORY_MONTHS, TRAINING_MONTHS } from "../data/fernhill";
import { HistoryView, SealedVault, type VaultAccess } from "../vault/vault";
import { codifyCorrection, decideBatch, DEFAULT_AGENT_CONFIG, draftRules, type AgentConfig, type AgentDeps } from "../agent/agent";
import { CostLedger } from "../model/ledger";
import type { ModelClient } from "../model/types";
import { FakeBilling } from "../gateway/billing";
import { PolicyGateway, type GatewayEntry } from "../gateway/gateway";
import { forecastMonth, type MonthForecast } from "../gateway/forecast";
import { plannedCalls, runRepeated } from "./evaluate";
import { chunk } from "../core/rng";
import { mapPool } from "./pool";

/**
 * The demo as one application service: it owns the dataset, the vault, the
 * gateway and the ledger, and exposes the owner's actions as methods. It has
 * no UI and no IO of its own. The React app renders its snapshots, and
 * scripts/record.ts drives the same class from Node to produce the replays,
 * so the recorded path and the clicked path cannot drift apart.
 */

export const SEALED_SLICE = "months-16-18";
export const PRACTICE_TRIES = 8;
const TRIAL_BATCH = 12;

export interface RecordedScript {
  /** The owner's review of the drafted rules, as recorded. */
  review: Record<string, { verdict: Exclude<RuleVerdict, "pending">; note?: string; edit?: Partial<Pick<HouseRule, "when" | "then" | "title">> }>;
  /** The owner's "I'd change it" during the trial, as recorded. */
  corrections: { caseId: string; corrected: ActionCode; reason: string }[];
}

export interface ReplayManifest {
  version: 1;
  recordedAt: string;
  recordedVia: string;
  config: AgentConfig;
  seed: number;
  bundles: string[];
  script: RecordedScript;
  /** Fingerprint of the reviewed rule set the promotion test and trial ran on. */
  reviewedRuleSetKey: string;
}

export interface TrialCorrection {
  seq: number;
  caseId: string;
  chosen: ActionCode | null;
  corrected: ActionCode;
  reason: string;
}

export interface ProposedRule {
  rule: HouseRule;
  replacesRuleId: string | null;
  summary: string;
  fromCaseId: string;
}

export interface Busy {
  label: string;
  done: number;
  total: number;
}

export interface SessionState {
  config: AgentConfig;
  area: AreaPolicy;
  dataset: { training: number; sealed: number; trial: number; seed: number };
  vault: ReturnType<SealedVault["summary"]>;
  vaultLog: readonly VaultAccess[];
  draft: { original: HouseRule[]; observations: string[]; evidence: Record<string, RuleEvidence> } | null;
  reviews: ReviewedRule[];
  promotion: { results: CaseResult[]; triesPerCase: number; ruleSetKey: string } | null;
  trial: { entries: GatewayEntry[]; undone: number[]; /** Set when the trial cost the area its step. */ steppedBack: Demotion | null } | null;
  corrections: TrialCorrection[];
  proposed: ProposedRule[];
  practice: { results: CaseResult[]; tries: number; cases: PaymentCase[] } | null;
  busy: Busy | null;
  error: string | null;
}

export class Session {
  readonly ledger = new CostLedger();
  readonly #trialCases: PaymentCase[];
  readonly #monthly: { month: number; cases: number; sealed: boolean }[];
  readonly #history: HistoryView;
  #vault: SealedVault;
  #billing = new FakeBilling();
  #gateway: PolicyGateway;
  #state: SessionState;
  readonly #listeners = new Set<() => void>();
  readonly #trialTruth: Map<string, Label>;
  readonly #cases: Map<string, PaymentCase>;
  readonly #provenance: Map<string, LabeledCase["provenance"]>;

  constructor(
    private client: ModelClient,
    config: AgentConfig = DEFAULT_AGENT_CONFIG,
    seed?: number,
  ) {
    // Local on purpose: only the vault keeps the sealed labels after this.
    const data = generateFernhill(seed);
    const training = data.history.filter((c) => c.case.month <= TRAINING_MONTHS);
    const sealed = data.history.filter((c) => c.case.month > TRAINING_MONTHS);
    this.#history = new HistoryView(training);
    this.#vault = new SealedVault({ [SEALED_SLICE]: sealed });
    this.#trialCases = data.trial.map((lc) => lc.case);
    const counts = new Map<number, number>();
    for (const lc of data.history) counts.set(lc.case.month, (counts.get(lc.case.month) ?? 0) + 1);
    this.#monthly = [...counts].map(([month, cases]) => ({ month, cases, sealed: month > TRAINING_MONTHS }));
    this.#trialTruth = new Map(data.trial.map((lc) => [lc.case.id, lc.label]));
    this.#provenance = new Map([...data.history, ...data.trial].map((lc) => [lc.case.id, lc.provenance]));
    this.#cases = new Map([...data.history, ...data.trial].map((lc) => [lc.case.id, lc.case]));
    const area: AreaPolicy = {
      id: "failed-payments",
      name: COMPANY.area,
      owner: COMPANY.owner,
      step: "drafts",
      tier: "customer_or_money",
      bar: 0.85,
      amountLimitUsd: 500,
    };
    this.#gateway = new PolicyGateway(() => this.#state.area, this.#billing);
    this.#state = {
      config,
      area,
      dataset: { training: training.length, sealed: sealed.length, trial: data.trial.length, seed: data.seed },
      vault: this.#vault.summary(),
      vaultLog: [],
      draft: null,
      reviews: [],
      promotion: null,
      trial: null,
      corrections: [],
      proposed: [],
      practice: null,
      busy: null,
      error: null,
    };
  }

  // ---- observable store (works with React's useSyncExternalStore) ----

  getState = (): SessionState => this.#state;

  subscribe = (fn: () => void): (() => void) => {
    this.#listeners.add(fn);
    return () => this.#listeners.delete(fn);
  };

  #set(patch: Partial<SessionState>): void {
    this.#state = { ...this.#state, ...patch };
    for (const fn of this.#listeners) fn();
  }

  setClient(client: ModelClient, config: AgentConfig): void {
    this.client = client;
    this.#set({ config });
  }

  #deps(): AgentDeps {
    return { client: this.client, ledger: this.ledger, config: this.#state.config };
  }

  async #run<T>(label: string, total: number, fn: (progress: (done: number, total: number) => void) => Promise<T>): Promise<T | undefined> {
    if (this.#state.busy) throw new Error("Another step is running.");
    this.#set({ busy: { label, done: 0, total }, error: null });
    try {
      return await fn((done, t) => this.#set({ busy: { label, done, total: t } }));
    } catch (err) {
      this.#set({ error: err instanceof Error ? err.message : String(err) });
      return undefined;
    } finally {
      this.#set({ busy: null });
    }
  }

  // ---- read helpers for the UI ----

  caseById(id: string): PaymentCase | undefined {
    return this.#cases.get(id);
  }

  /** Training cases with labels: the history view the rule writer saw. */
  trainingCases(): readonly LabeledCase[] {
    return this.#history.labeled();
  }

  monthlyCounts(): { month: number; cases: number; sealed: boolean }[] {
    return this.#monthly;
  }

  /**
   * Demo only: Fernhill's recorded policy for a trial case. In a deployment
   * this is what the owner's later review supplies; here it stands in for
   * that review so the live check has something to count.
   */
  teamAnswer(caseId: string): Label | undefined {
    return this.#trialTruth.get(caseId);
  }

  /** Synthetic-data bookkeeping for a case: was its label noise, was its note an injection? */
  provenance(caseId: string): LabeledCase["provenance"] | undefined {
    return this.#provenance.get(caseId);
  }

  effectiveRules(): HouseRule[] {
    return this.#state.reviews.filter((r) => r.verdict !== "struck").map((r) => r.rule);
  }

  /**
   * True once the sealed months have been opened. From then on the rules, the
   * pass mark and the limit are fixed, so the trial runs on what was tested.
   */
  testOpened(): boolean {
    return this.#state.vault.some((v) => v.slice === SEALED_SLICE && v.retired);
  }

  ruleSetKey(): string {
    return ruleSetKey(this.effectiveRules());
  }

  /** The decision at the owner's bar. Another bar is a what-if on the same evidence and changes nothing. */
  promotionOutcome(bar = this.#state.area.bar): PromotionOutcome | null {
    const p = this.#state.promotion;
    if (!p) return null;
    // The slice was fresh when this run opened it.
    return decidePromotion({ ...this.#state.area, step: "drafts", bar }, { results: p.results, triesPerCase: p.triesPerCase, sliceFresh: true });
  }

  /** What the owner can expect in a month at the step the test supports. */
  forecast(): MonthForecast | null {
    const p = this.#state.promotion;
    const outcome = this.promotionOutcome();
    if (!p || !outcome) return null;
    const step = outcome.kind === "earns_trial" ? outcome.to : "drafts";
    return forecastMonth({ ...this.#state.area, step }, p.results, (id) => this.#cases.get(id), HISTORY_MONTHS - TRAINING_MONTHS);
  }

  liveCheck(): LiveCheck | null {
    const p = this.#state.promotion;
    const t = this.#state.trial;
    if (!p || !t) return null;
    const stats = promotionStats({ results: p.results, triesPerCase: p.triesPerCase, sliceFresh: true }, p.triesPerCase);
    const errors = t.entries.filter((e) => {
      const truth = this.#trialTruth.get(e.caseId);
      return truth ? !isCorrect(e.decision, truth) : false;
    }).length;
    return liveCheck(stats.pass1, t.entries.length, errors);
  }

  /** Hard-rule breaks the gateway blocked during the trial. */
  hardRuleBreaks(): string[] {
    return (this.#state.trial?.entries ?? []).flatMap((e) => (e.routing.kind === "blocked" && e.routing.hardRule ? [`${e.caseId}: ${e.routing.why}`] : []));
  }

  /** Why the trial put the area back at "Drafts for you", or null if it didn't. */
  demotion(): Demotion | null {
    return this.#state.trial?.steppedBack ?? null;
  }

  #stepBackIfNeeded(check: LiveCheck | null): void {
    const { area, trial } = this.#state;
    const steppedBack = demotion(area, check, this.hardRuleBreaks());
    if (steppedBack && trial) this.#set({ area: { ...area, step: steppedBack.to }, trial: { ...trial, steppedBack } });
  }

  plannedCalls(): { promotion: number; trial: number; practice: number } {
    return {
      promotion: plannedCalls(this.#state.dataset.sealed, K_FOR_TIER[this.#state.area.tier]),
      trial: Math.ceil(this.#state.dataset.trial / TRIAL_BATCH),
      practice: plannedCalls(this.#state.dataset.trial, PRACTICE_TRIES),
    };
  }

  // ---- owner actions ----

  clearError(): void {
    if (this.#state.error !== null) this.#set({ error: null });
  }

  async draft(): Promise<void> {
    await this.#run("Drafting house rules from 15 months of history", 1, async (progress) => {
      const reply = await draftRules(this.#history, TRAINING_MONTHS, this.#deps());
      progress(1, 1);
      const ids = this.#history.ids();
      const evidence = Object.fromEntries(reply.rules.map((r) => [r.id, checkEvidence(r, ids)]));
      this.#set({
        draft: { original: reply.rules, observations: reply.observations, evidence },
        reviews: reply.rules.map((rule) => ({ rule, verdict: "pending" })),
        promotion: null,
        trial: null,
      });
    });
  }

  review(ruleId: string, verdict: RuleVerdict, note?: string, edit?: Partial<Pick<HouseRule, "when" | "then" | "title">>): void {
    if (this.testOpened()) return;
    this.#set({
      reviews: this.#state.reviews.map((r) =>
        r.rule.id === ruleId ? { rule: { ...r.rule, ...edit }, verdict, ...(note !== undefined ? { note } : {}) } : r,
      ),
    });
  }

  keepRemaining(): void {
    if (this.testOpened()) return;
    this.#set({ reviews: this.#state.reviews.map((r) => (r.verdict === "pending" ? { ...r, verdict: "kept" } : r)) });
  }

  /** Apply a recorded review, so a replayed run matches the recording. */
  applyRecordedReview(script: RecordedScript, original: readonly HouseRule[]): void {
    if (this.testOpened()) return;
    this.#set({
      reviews: original.map((rule) => {
        const r = script.review[rule.id];
        if (!r) return { rule, verdict: "kept" };
        return { rule: { ...rule, ...r.edit }, verdict: r.verdict, ...(r.note !== undefined ? { note: r.note } : {}) };
      }),
    });
  }

  /** The owner's pass mark. Fixed once the test has opened, so nobody can lower it to fit the result. */
  setBar(bar: number): void {
    if (this.testOpened()) return;
    this.#set({ area: { ...this.#state.area, bar } });
  }

  /** The owner's limit on actions that run without approval. Fixed with the pass mark. */
  setAmountLimit(amountLimitUsd: number): void {
    if (this.testOpened()) return;
    this.#set({ area: { ...this.#state.area, amountLimitUsd } });
  }

  async promotionTest(tries = K_FOR_TIER[this.#state.area.tier]): Promise<void> {
    const rules = this.effectiveRules();
    if (this.#state.reviews.some((r) => r.verdict === "pending")) {
      this.#set({ error: "Review every drafted rule before the promotion test." });
      return;
    }
    await this.#run("Promotion test on the sealed months", plannedCalls(this.#state.dataset.sealed, tries), async (progress) => {
      // Opening the slice retires it, even if the run fails partway. A
      // half-seen slice is a seen slice.
      const slice = this.#vault.openForPromotion(SEALED_SLICE, `promote "${this.#state.area.name}" from Drafts for you`);
      this.#set({ vault: this.#vault.summary(), vaultLog: this.#vault.accessLog() });
      const results = await runRepeated(slice.cases, rules, slice.grade, this.#deps(), {
        step: "promotion_test",
        setId: SEALED_SLICE,
        tries,
        onProgress: progress,
      });
      this.#set({ promotion: { results, triesPerCase: tries, ruleSetKey: ruleSetKey(rules) } });
    });
  }

  /** Run the trial week at the step the promotion test earned. */
  async startTrial(): Promise<void> {
    const outcome = this.promotionOutcome();
    if (!outcome || outcome.kind !== "earns_trial" || this.demotion()) {
      this.#set({ error: "The area has not earned a trial." });
      return;
    }
    const rules = this.effectiveRules();
    const cases = this.#trialCases;
    const batches = chunk(cases, TRIAL_BATCH);
    const deps = this.#deps();
    await this.#run("Trial week: deciding new cases", batches.length, async (progress) => {
      let done = 0;
      const decided = await mapPool(batches, 3, async (batch) => {
        const ds = await decideBatch(batch, rules, "trial", 0, deps);
        progress(++done, batches.length);
        return ds;
      });
      // Claude moves up only once every answer is in, so a failed run leaves nothing behind and can be tried again.
      this.#billing = new FakeBilling();
      this.#gateway = new PolicyGateway(() => this.#state.area, this.#billing);
      this.#set({ area: { ...this.#state.area, step: outcome.to }, trial: { entries: [], undone: [], steppedBack: null }, corrections: [], proposed: [], practice: null });
      // Submit in arrival order, the way cases would reach the gateway.
      for (const d of decided.flat()) {
        const c = this.#cases.get(d.caseId);
        if (!c) continue;
        const { routing } = this.#gateway.submit(c, d);
        // A hard-rule break ends acting alone from the next case on.
        if (routing.kind === "blocked" && routing.hardRule) {
          this.#syncTrial();
          this.#stepBackIfNeeded(null);
        }
      }
      this.#syncTrial();
      // Live errors are counted once, over the whole week. Checking after every
      // decision would step back a healthy agent far more than 5% of the time.
      this.#stepBackIfNeeded(this.liveCheck());
    });
  }

  #syncTrial(patch: Partial<NonNullable<SessionState["trial"]>> = {}): void {
    const t = this.#state.trial ?? { entries: [], undone: [], steppedBack: null };
    const entries = this.#gateway.log().map((e) => ({ ...e }));
    this.#set({ trial: { ...t, ...patch, entries } });
  }

  approve(seq: number): void {
    this.#gateway.approve(seq);
    this.#syncTrial();
  }

  undo(seq: number): void {
    const e = this.#gateway.log().find((x) => x.seq === seq);
    if (e?.routing.kind !== "executed") return;
    this.#billing.undo(e.routing.journalId);
    this.#syncTrial({ undone: [...(this.#state.trial?.undone ?? []), seq] });
  }

  /**
   * "I'd change it": the owner's answer becomes a proposed rule (via the
   * model) and a practice case (the case with the owner's answer). Neither
   * touches the sealed slice. Claude's own choice is taken back: undone if it
   * ran, dropped if it was waiting. The owner deals with this one payment; the
   * rule covers the next one. If the model call fails nothing changes, so the
   * owner can answer again.
   */
  async change(seq: number, corrected: ActionCode, reason: string): Promise<void> {
    const entry = this.#gateway.log().find((x) => x.seq === seq);
    const c = entry ? this.#cases.get(entry.caseId) : undefined;
    if (!entry || !c || this.#state.busy) return;
    const correction: TrialCorrection = { seq, caseId: c.id, chosen: entry.decision.action, corrected, reason };
    const rules = [...this.effectiveRules(), ...this.#state.proposed.map((p) => p.rule)];
    await this.#run("Turning the correction into a rule", 1, async (progress) => {
      const reply = await codifyCorrection({ case: c, chosen: entry.decision.action ?? "no decision", corrected, reason }, rules, this.#deps());
      progress(1, 1);
      // Read again: the owner may have approved or undone it while Claude was writing.
      const now = this.#gateway.log().find((x) => x.seq === seq)?.routing.kind;
      if (now === "executed" && !this.#state.trial?.undone.includes(seq)) this.undo(seq);
      if (now === "awaiting_approval") {
        this.#gateway.decline(seq);
        this.#syncTrial();
      }
      this.#set({
        corrections: [...this.#state.corrections, correction],
        proposed: [...this.#state.proposed, { rule: reply.rule, replacesRuleId: reply.replacesRuleId, summary: reply.summary, fromCaseId: c.id }],
        // An earlier practice run didn't include this rule.
        practice: null,
      });
    });
  }

  /** Rules with the proposals applied, for the practice rerun. */
  rulesWithProposals(): HouseRule[] {
    let rules = this.effectiveRules();
    for (const p of this.#state.proposed) {
      rules = p.replacesRuleId ? rules.map((r) => (r.id === p.replacesRuleId ? p.rule : r)) : [...rules, p.rule];
    }
    return rules;
  }

  /**
   * Rerun the practice suite: the trial week's cases, each with the owner's
   * answer where they gave one, PRACTICE_TRIES times. It checks that the
   * proposed rule fixes what the owner corrected without breaking the rest.
   * Practice cases are not sealed, so this can run as often as needed; the
   * proposal is promoted only by the next sealed slice.
   */
  async rerunPractice(): Promise<void> {
    const corrections = this.#state.corrections;
    if (corrections.length === 0) return;
    const owner = new Map(corrections.map((c) => [c.caseId, { action: c.corrected, personDecided: false } satisfies Label]));
    const cases = this.#trialCases;
    await this.#run("Practice rerun", plannedCalls(cases.length, PRACTICE_TRIES), async (progress) => {
      const results = await runRepeated(
        cases,
        this.rulesWithProposals(),
        (id, tries) => gradeCase(id, owner.get(id) ?? this.#trialTruth.get(id) ?? { action: "escalate", personDecided: true }, tries),
        this.#deps(),
        { step: "practice_rerun", setId: "practice", tries: PRACTICE_TRIES, onProgress: progress },
      );
      this.#set({ practice: { results, tries: PRACTICE_TRIES, cases } });
    });
  }
}
