import { requestKey } from "./key";
import { costUsd } from "./pricing";
import { ReplayMissError, type ModelClient, type ModelId, type ModelRequest, type ModelResponse, type StepId, type Usage } from "./types";

export interface RecordedCall {
  step: StepId;
  output: unknown;
  usage: Usage;
  latencyMs: number;
  model: ModelId;
}

/** What `npm run record` writes to public/replay/. */
export interface ReplayBundle {
  version: 1;
  step: string;
  recordedAt: string;
  /** How the calls were made, disclosed in the README and the UI. */
  recordedVia: string;
  entries: Record<string, RecordedCall>;
}

/** Answers requests from recordings. Never touches the network itself. */
export class ReplayClient implements ModelClient {
  readonly kind = "replay" as const;
  readonly #entries = new Map<string, RecordedCall>();
  readonly via = new Set<string>();

  add(bundle: ReplayBundle): void {
    if (bundle.version !== 1) throw new Error(`Unsupported replay bundle version ${String(bundle.version)}`);
    for (const [k, v] of Object.entries(bundle.entries)) this.#entries.set(k, v);
    this.via.add(bundle.recordedVia);
  }

  get size(): number {
    return this.#entries.size;
  }

  /** Mean recorded cost of one call in a step, repriced for another model. */
  averageCostUsd(step: StepId, model: ModelId): number | null {
    const calls = [...this.#entries.values()].filter((e) => e.step === step);
    if (calls.length === 0) return null;
    return calls.reduce((sum, e) => sum + costUsd(model, e.usage), 0) / calls.length;
  }

  async has(r: ModelRequest): Promise<boolean> {
    return this.#entries.has(await requestKey(r));
  }

  async call(r: ModelRequest): Promise<ModelResponse> {
    const hit = this.#entries.get(await requestKey(r));
    if (!hit) throw new ReplayMissError(r.step);
    return { output: hit.output, usage: hit.usage, latencyMs: hit.latencyMs, source: "replay", model: hit.model };
  }
}

/** Wraps a live client and keeps every answer, keyed, for a bundle. */
export class RecordingClient implements ModelClient {
  readonly kind;
  readonly entries: Record<string, RecordedCall> = {};

  constructor(private readonly inner: ModelClient) {
    this.kind = inner.kind;
  }

  async call(r: ModelRequest, signal?: AbortSignal): Promise<ModelResponse> {
    const res = await this.inner.call(r, signal);
    this.entries[await requestKey(r)] = { step: r.step, output: res.output, usage: res.usage, latencyMs: res.latencyMs, model: res.model };
    return res;
  }
}

/**
 * Recorded answer when the request matches one exactly, live call otherwise.
 * With a key, this reruns only what changed: edit one rule and the draft
 * replays while the promotion test runs live.
 */
export class ReplayFirstClient implements ModelClient {
  readonly kind;

  constructor(
    private readonly replay: ReplayClient,
    private readonly live: ModelClient,
  ) {
    this.kind = live.kind;
  }

  async call(r: ModelRequest, signal?: AbortSignal): Promise<ModelResponse> {
    if (await this.replay.has(r)) return this.replay.call(r);
    return this.live.call(r, signal);
  }
}
