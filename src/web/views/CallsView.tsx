import { useSyncExternalStore } from "react";
import { PRICING_SOURCE, PRICES } from "../../model/pricing";
import type { StepId } from "../../model/types";
import { useDemo } from "../context";
import { Inspect } from "../Inspect";
import { int, seconds, tokens, usd } from "../format";

const STEP_NAMES: Record<StepId, string> = {
  draft_rules: "Writing your house rules",
  promotion_test: "Taking the test",
  trial: "Working the trial week",
  codify_correction: "Turning your answer into a rule",
  practice_rerun: "Checking the new rule",
};

export function CallsView() {
  const { session, state, manifest } = useDemo();
  const version = useSyncExternalStore(session.ledger.subscribe.bind(session.ledger), () => session.ledger.entries().length);
  const rows = session.ledger.byStep();
  const total = rows.reduce((s, r) => ({ calls: s.calls + r.calls, cost: s.cost + r.costUsd, live: s.live + r.live }), { calls: 0, cost: 0, live: 0 });
  void version;
  const trial = rows.find((r) => r.step === "trial");

  return (
    <>
      <header className="page-head">
        <h1>What the AI costs</h1>
        <p>
          {total.calls === 0
            ? "Claude hasn't done any paid work yet. The cost shows up here once it writes your house rules."
            : `Everything Claude has done so far ${total.live > 0 ? "comes to" : "would cost"} about ${usd(total.cost)}.`}
          {total.calls > 0 && trial && ` In the trial week that was ${trial.costUsd / state.dataset.trial < 0.01 ? "less than a cent" : `about ${usd(trial.costUsd / state.dataset.trial)}`} for each failed payment.`}
          {total.live === 0 && " This demo plays back a recorded run, so nothing is charged."}
        </p>
      </header>
      {rows.length > 0 && (
        <section>
          <ul className="plain-list">
            {rows.map((r) => <li key={r.step}><strong>{STEP_NAMES[r.step]}</strong><span>{usd(r.costUsd)}</span></li>)}
          </ul>
        </section>
      )}
      <Inspect label="Inspect how this is worked out">
      <section>
        {rows.length > 0 && (
          <table className="grid">
            <thead>
              <tr>
                <th>Step</th><th className="num">Calls</th><th className="num">Input</th><th className="num">Cache read</th><th className="num">Output</th>
                <th className="num">Model time</th><th className="num">Cost</th><th>Source</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.step}>
                  <td>{STEP_NAMES[r.step]}</td>
                  <td className="num">{int(r.calls)}</td>
                  <td className="num">{tokens(r.usage.inputTokens + r.usage.cacheWriteTokens)}</td>
                  <td className="num">{tokens(r.usage.cacheReadTokens)}</td>
                  <td className="num">{tokens(r.usage.outputTokens)}</td>
                  <td className="num">{seconds(r.latencyMs)}</td>
                  <td className="num">{usd(r.costUsd)}</td>
                  <td>{r.live === 0 ? "Recorded" : r.replayed === 0 ? "Live" : `${r.live} live, ${r.replayed} recorded`}</td>
                </tr>
              ))}
              <tr>
                <td><strong>Total</strong></td>
                <td className="num"><strong>{int(total.calls)}</strong></td>
                <td colSpan={4} />
                <td className="num"><strong>{usd(total.cost)}</strong></td>
                <td>{total.live > 0 ? `${total.live} live` : ""}</td>
              </tr>
            </tbody>
          </table>
        )}
      </section>
      <section>
        <div className="section-head"><h2>How these numbers are made</h2></div>
        <ul className="observations">
          <li>
            Prices are list prices per million tokens from <a href={PRICING_SOURCE.url}>the pricing page</a>, checked {PRICING_SOURCE.checked}.
            {" "}{Object.entries(PRICES).map(([m, p]) => `${m}: $${p.input} in, $${p.output} out`).join("; ")}.
          </li>
          <li>Model time adds up each call's duration. Calls run several at a time, so the wait is shorter.</li>
          {manifest && (
            <li>
              The recording was made with {manifest.recordedVia}, which adds about 600 tokens of its own to each call's input. A direct API call from
              this page sends the same prompt without them, so live input counts run a little lower. Cache writes are priced at the five-minute rate.
            </li>
          )}
          <li>Output tokens include Claude's thinking, which is always on for {session.getState().config.model}. Effort is set per step: high to draft rules, low to apply them.</li>
        </ul>
      </section>
      </Inspect>
    </>
  );
}
