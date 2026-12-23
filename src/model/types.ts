/**
 * The seam between the app and any model. Requests are provider-neutral and
 * fully determine the response we expect, which is what lets a recorded run
 * stand in for a live one: same request, same key, same answer.
 */

export const MODELS = ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"] as const;
export type ModelId = (typeof MODELS)[number];

export type Effort = "low" | "medium" | "high";

/** The pipeline steps that call a model. Used for the cost ledger. */
export type StepId = "draft_rules" | "promotion_test" | "trial" | "codify_correction" | "practice_rerun";

export interface ModelRequest {
  step: StepId;
  model: ModelId;
  effort: Effort;
  /** Instructions. Stable across a step, so it is the cached prefix. */
  system: string;
  user: string;
  /** JSON Schema the reply must match; the API enforces it. */
  schemaName: string;
  jsonSchema: Record<string, unknown>;
  maxTokens: number;
  /**
   * Which repetition this is. A promotion test asks the same kind of
   * question k times on purpose; the sample index keeps those distinct.
   */
  sample: number;
}

export interface Usage {
  inputTokens: number;
  cacheWriteTokens: number;
  cacheReadTokens: number;
  outputTokens: number;
}

export interface ModelResponse {
  /** Parsed JSON. Not yet validated: the agent layer does that, once, for every client. */
  output: unknown;
  usage: Usage;
  latencyMs: number;
  source: "live" | "replay";
  model: ModelId;
}

export interface ModelClient {
  readonly kind: "anthropic" | "replay" | "claude-code" | "spy";
  call(request: ModelRequest, signal?: AbortSignal): Promise<ModelResponse>;
}

/**
 * The model answered, and the answer can't be used: it declined, ran out of
 * tokens or wasn't JSON. Kept apart from network errors because a test has to
 * count these as wrong. It was still paid for, so it carries its usage.
 */
export class UnusableReplyError extends Error {
  constructor(
    readonly reason: "refusal" | "invalid_output",
    message: string,
    readonly response: Omit<ModelResponse, "output">,
  ) {
    super(message);
    this.name = "UnusableReplyError";
  }
}

export class ReplayMissError extends Error {
  constructor(readonly step: StepId) {
    super(`No recorded answer for this ${step} request. Add an API key in Settings to run it live.`);
    this.name = "ReplayMissError";
  }
}
