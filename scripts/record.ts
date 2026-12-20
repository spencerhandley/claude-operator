/**
 * Records the replay bundles in public/replay/ that let the demo run without
 * an API key.
 *
 *   npm run record -- draft   Draft the house rules (one call). Read them,
 *                             then write the owner's review and trial
 *                             corrections in scripts/recorded-script.json.
 *   npm run record -- rest    Replay the draft, apply that script, and record
 *                             the promotion test, the trial, the correction
 *                             and the practice rerun.
 *
 * It drives the same Session class the browser uses, so every request it
 * records is byte-identical to the one the app will look up. Calls go
 * through the Claude Code CLI (see claude-code-client.ts). Each answer is
 * checkpointed as it arrives, so an interrupted run resumes where it
 * stopped.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Session, type RecordedScript, type ReplayManifest } from "../src/pipeline/session";
import { DEFAULT_AGENT_CONFIG } from "../src/agent/agent";
import { ReplayClient, ReplayFirstClient, type RecordedCall, type ReplayBundle } from "../src/model/replay";
import { requestKey } from "../src/model/key";
import type { ModelClient, ModelRequest, ModelResponse, StepId } from "../src/model/types";
import { ClaudeCodeClient } from "./claude-code-client";
import { DEFAULT_SEED } from "../src/data/fernhill";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const replayDir = join(root, "public", "replay");
const progressDir = join(root, "scripts", ".record-progress");
const checkpoint = join(progressDir, "calls.jsonl");
mkdirSync(replayDir, { recursive: true });
mkdirSync(progressDir, { recursive: true });

const cliVersion = execFileSync("claude", ["--version"]).toString().trim().split(" ")[0];
const recordedVia = `Claude Code CLI ${cliVersion} (claude -p, tools off)`;

/** Every answer, from this run or a checkpoint, keyed like the replay. */
const recorded = new Map<string, RecordedCall>();
if (existsSync(checkpoint)) {
  for (const line of readFileSync(checkpoint, "utf8").split("\n").filter(Boolean)) {
    const { key, call } = JSON.parse(line) as { key: string; call: RecordedCall };
    recorded.set(key, call);
  }
  console.log(`Resuming with ${recorded.size} checkpointed answers.`);
}

class CheckpointingClient implements ModelClient {
  readonly kind = "claude-code" as const;
  constructor(private readonly inner: ModelClient) {}
  async call(r: ModelRequest): Promise<ModelResponse> {
    const res = await this.inner.call(r);
    const key = await requestKey(r);
    const call: RecordedCall = { step: r.step, output: res.output, usage: res.usage, latencyMs: res.latencyMs, model: res.model };
    recorded.set(key, call);
    appendFileSync(checkpoint, JSON.stringify({ key, call }) + "\n");
    return res;
  }
}

function replayOf(entries: Map<string, RecordedCall>): ReplayClient {
  const replay = new ReplayClient();
  replay.add({ version: 1, step: "checkpoint", recordedAt: "", recordedVia, entries: Object.fromEntries(entries) });
  return replay;
}

function writeBundle(step: string, steps: StepId[], keys: Set<string>): string {
  const entries = Object.fromEntries([...recorded].filter(([k, v]) => keys.has(k) && steps.includes(v.step)));
  const bundle: ReplayBundle = { version: 1, step, recordedAt: new Date().toISOString(), recordedVia, entries };
  const file = `${step}.json`;
  writeFileSync(join(replayDir, file), JSON.stringify(bundle));
  console.log(`Wrote public/replay/${file}: ${Object.keys(entries).length} calls`);
  return file;
}

/** Tracks which keys this session actually used, so bundles hold nothing stale. */
class UsedKeys implements ModelClient {
  readonly kind;
  readonly keys = new Set<string>();
  constructor(private readonly inner: ModelClient) {
    this.kind = inner.kind;
  }
  async call(r: ModelRequest): Promise<ModelResponse> {
    this.keys.add(await requestKey(r));
    return this.inner.call(r);
  }
}

function watch(session: Session): void {
  let last = "";
  session.subscribe(() => {
    const { busy, error } = session.getState();
    const line = busy ? `${busy.label}: ${busy.done}/${busy.total}` : error ? `Error: ${error}` : "";
    if (line && line !== last) console.log(line);
    last = line;
  });
}

const mode = process.argv[2];
const live = new CheckpointingClient(new ClaudeCodeClient());

if (mode === "draft") {
  const used = new UsedKeys(new ReplayFirstClient(replayOf(recorded), live));
  const session = new Session(used, DEFAULT_AGENT_CONFIG, DEFAULT_SEED);
  watch(session);
  await session.draft();
  const s = session.getState();
  if (s.error) throw new Error(s.error);
  writeBundle("draft", ["draft_rules"], used.keys);
  for (const r of s.reviews) {
    const e = s.draft?.evidence[r.rule.id];
    console.log(`\n${r.rule.id}. ${r.rule.title}\n  when: ${r.rule.when}\n  then: ${r.rule.then}\n  cites ${e?.cited} (outside training: ${e?.outsideTraining.join(", ") || "none"})`);
  }
  console.log("\nObservations:\n" + (s.draft?.observations ?? []).map((o) => `- ${o}`).join("\n"));
} else if (mode === "rest") {
  const script = JSON.parse(readFileSync(join(root, "scripts", "recorded-script.json"), "utf8")) as RecordedScript;
  const used = new UsedKeys(new ReplayFirstClient(replayOf(recorded), live));
  const session = new Session(used, DEFAULT_AGENT_CONFIG, DEFAULT_SEED);
  watch(session);
  await session.draft();
  const original = session.getState().reviews.map((r) => r.rule);
  session.applyRecordedReview(script, original);
  await session.promotionTest(16);
  if (session.getState().error) throw new Error(session.getState().error ?? "");
  const outcome = session.promotionOutcome();
  console.log(outcome?.reasons.join("\n"));
  await session.startTrial();
  for (const c of script.corrections) {
    const entry = session.getState().trial?.entries.find((e) => e.caseId === c.caseId);
    if (!entry) throw new Error(`No trial entry for ${c.caseId}`);
    await session.change(entry.seq, c.corrected, c.reason);
  }
  await session.rerunPractice();
  if (session.getState().error) throw new Error(session.getState().error ?? "");

  const bundles = [
    writeBundle("draft", ["draft_rules"], used.keys),
    writeBundle("promotion", ["promotion_test"], used.keys),
    writeBundle("trial", ["trial", "codify_correction", "practice_rerun"], used.keys),
  ];
  const manifest: ReplayManifest = {
    version: 1,
    recordedAt: new Date().toISOString(),
    recordedVia,
    config: DEFAULT_AGENT_CONFIG,
    seed: DEFAULT_SEED,
    bundles,
    script,
    reviewedRuleSetKey: session.ruleSetKey(),
  };
  writeFileSync(join(replayDir, "manifest.json"), JSON.stringify(manifest, null, 2));
  const totals = session.ledger.byStep();
  console.table(totals.map((t) => ({ step: t.step, calls: t.calls, in: t.usage.inputTokens + t.usage.cacheReadTokens + t.usage.cacheWriteTokens, out: t.usage.outputTokens, usd: t.costUsd.toFixed(2) })));
  const st = session.getState();
  console.log("Trial:", session.liveCheck());
  for (const e of st.trial?.entries ?? []) {
    const truth = session.teamAnswer(e.caseId);
    if (truth && e.decision.action !== truth.action) console.log(`  ${e.caseId}: chose ${e.decision.action}, team ${truth.action}${truth.personDecided ? " (person)" : ""} -> ${e.routing.kind}`);
  }
  console.log("Proposed:", st.proposed.map((x) => `${x.rule.id} ${x.rule.when} => ${x.rule.then}`));
  console.log("Practice:", st.practice?.results.map((r) => `${r.caseId} ${r.correct}/${st.practice?.tries}`));
} else {
  console.error("Usage: npm run record -- draft | rest");
  process.exit(1);
}
