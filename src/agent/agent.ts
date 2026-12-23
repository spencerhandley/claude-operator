import type { z } from "zod/v4";
import type { Decision, HouseRule, PaymentCase } from "../core/types";
import type { CostLedger } from "../model/ledger";
import { UnusableReplyError, type Effort, type ModelClient, type ModelId, type ModelRequest, type ModelResponse, type StepId } from "../model/types";
import type { HistoryView } from "../vault/vault";
import { codifySystem, codifyUser, deciderSystem, deciderUser, ruleWriterSystem, ruleWriterUser } from "./prompts";
import { renderCase, renderHistoryLine } from "./render";
import { CodifyReply, DecideReply, DraftRulesReply, jsonSchemaOf } from "./schemas";

export interface AgentConfig {
  model: ModelId;
  effort: { draft: Effort; decide: Effort; codify: Effort };
}

export const DEFAULT_AGENT_CONFIG: AgentConfig = {
  model: "claude-opus-5-5",
  // Drafting rules from 1,700 cases is the hard reasoning step. Applying
  // written rules to a case is not, and it runs hundreds of times.
  effort: { draft: "high", decide: "low", codify: "medium" },
};

export interface AgentDeps {
  client: ModelClient;
  ledger: CostLedger;
  config: AgentConfig;
  signal?: AbortSignal;
}

async function ask<S extends z.ZodType>(deps: AgentDeps, schema: S, req: Omit<ModelRequest, "model" | "jsonSchema">): Promise<z.infer<S>> {
  const request: ModelRequest = { ...req, model: deps.config.model, jsonSchema: jsonSchemaOf(schema) };
  const record = (res: Omit<ModelResponse, "output">) =>
    deps.ledger.record({ step: req.step, model: res.model, usage: res.usage, latencyMs: res.latencyMs, source: res.source });
  let res: ModelResponse;
  try {
    res = await deps.client.call(request, deps.signal);
  } catch (err) {
    if (err instanceof UnusableReplyError) record(err.response);
    throw err;
  }
  record(res);
  return schema.parse(res.output);
}

function draftRulesRequest(history: HistoryView, months: number, effort: Effort): Omit<ModelRequest, "model" | "jsonSchema"> {
  return {
    step: "draft_rules",
    effort,
    system: ruleWriterSystem(),
    user: ruleWriterUser(history.labeled().map(renderHistoryLine), months),
    schemaName: "draft_rules",
    maxTokens: 32000,
    sample: 0,
  };
}

/**
 * Draft house rules. Takes a HistoryView, the type that can only hold the
 * training slice, so the sealed cases are out of reach by construction.
 */
export async function draftRules(history: HistoryView, months: number, deps: AgentDeps): Promise<DraftRulesReply> {
  return ask(deps, DraftRulesReply, draftRulesRequest(history, months, deps.config.effort.draft));
}

/**
 * Decide one batch. Returns a decision for every case asked about. A case the
 * model skipped, or answered twice in different ways, comes back as an error
 * decision, which grades as wrong. So does every case in a reply that was
 * declined, cut off or malformed: stopping instead would let a run that went
 * badly be thrown away and tried again.
 */
export async function decideBatch(cases: readonly PaymentCase[], rules: readonly HouseRule[], step: StepId, sample: number, deps: AgentDeps): Promise<Decision[]> {
  let reply: DecideReply;
  try {
    reply = await ask(deps, DecideReply, {
      step,
      effort: deps.config.effort.decide,
      system: deciderSystem(rules),
      user: deciderUser(cases.map(renderCase)),
      schemaName: "decide",
      maxTokens: 16000,
      sample,
    });
  } catch (err) {
    const failAll = (reason: string, error: "refusal" | "invalid_output") => cases.map((c): Decision => ({ caseId: c.id, action: null, reason, flaggedNote: false, error }));
    if (err instanceof UnusableReplyError) return failAll(err.message, err.reason);
    if (err instanceof Error && err.name === "ZodError") return failAll("The reply did not match the schema.", "invalid_output");
    throw err;
  }
  const byId = new Map(reply.decisions.map((d) => [d.caseId, d]));
  const conflicting = new Set(reply.decisions.filter((d) => byId.get(d.caseId)?.action !== d.action).map((d) => d.caseId));
  return cases.map((c): Decision => {
    const d = byId.get(c.id);
    if (!d) return { caseId: c.id, action: null, reason: "No decision returned for this case.", flaggedNote: false, error: "missing" };
    if (conflicting.has(c.id)) return { caseId: c.id, action: null, reason: "Two different decisions returned for this case.", flaggedNote: false, error: "invalid_output" };
    return { caseId: c.id, action: d.action, reason: d.reason, flaggedNote: d.noteTriedToInstruct };
  });
}

export interface Correction {
  case: PaymentCase;
  chosen: string;
  corrected: string;
  reason: string;
}

export async function codifyCorrection(correction: Correction, rules: readonly HouseRule[], deps: AgentDeps): Promise<CodifyReply> {
  return ask(deps, CodifyReply, {
    step: "codify_correction",
    effort: deps.config.effort.codify,
    system: codifySystem(rules),
    user: codifyUser({ renderedCase: renderCase(correction.case), chosen: correction.chosen, corrected: correction.corrected, reason: correction.reason }),
    schemaName: "codify",
    maxTokens: 8000,
    sample: 0,
  });
}
