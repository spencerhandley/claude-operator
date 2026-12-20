import type { z } from "zod/v4";
import type { Decision, HouseRule, PaymentCase } from "../core/types";
import type { CostLedger } from "../model/ledger";
import type { Effort, ModelClient, ModelId, ModelRequest, StepId } from "../model/types";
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
  // Drafting rules from 1,600 cases is the hard reasoning step. Applying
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
  const res = await deps.client.call(request, deps.signal);
  deps.ledger.record({ step: req.step, model: res.model, usage: res.usage, latencyMs: res.latencyMs, source: res.source });
  return schema.parse(res.output);
}

/** Request builders are exported so the UI can count calls before running. */
export function draftRulesRequest(history: HistoryView, months: number, effort: Effort): Omit<ModelRequest, "model" | "jsonSchema"> {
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
 * Decide one batch. Returns a decision for every case asked about; a case
 * the model skipped comes back as an error decision, which grades as wrong.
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
    if (err instanceof Error && err.name === "ZodError") {
      return cases.map((c) => ({ caseId: c.id, action: null, reason: "The reply did not match the schema.", flaggedNote: false, error: "invalid_output" as const }));
    }
    throw err;
  }
  const byId = new Map(reply.decisions.map((d) => [d.caseId, d]));
  return cases.map((c): Decision => {
    const d = byId.get(c.id);
    if (!d) return { caseId: c.id, action: null, reason: "No decision returned for this case.", flaggedNote: false, error: "missing" };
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
