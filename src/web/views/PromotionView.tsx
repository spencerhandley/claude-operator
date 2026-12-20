import { useState } from "react";
import { ACTION_SHORT } from "../../core/actions";
import { K_FOR_TIER, STEP_LABELS, fmt } from "../../core/ladder";
import type { CaseResult } from "../../core/grading";
import { useDemo, useReplayFit } from "../context";
import { pct, usd } from "../format";
import { PassCurve } from "../charts";
import { CasePeek } from "./RulesView";

export function PromotionView() {
  const { session, state, live, replay, go, openSettings } = useDemo();
  const fit = useReplayFit();
  const k = K_FOR_TIER[state.area.tier];
  const calls = session.plannedCalls().promotion;
  const perCall = replay.averageCostUsd("promotion_test", state.config.model);
  const sealed = state.vault[0];
  const pending = state.reviews.some((r) => r.verdict === "pending");
  const ready = state.reviews.length > 0 && !pending;

  return (
    <>
      <header className="page-head">
        <h1>Promotion test on the sealed months</h1>
        <p>
          Claude decides every sealed case {k} times with the reviewed rules, in a new random batch each time. {k} because mistakes in this area
          reach a customer or move money (8 if one click undoes them, 32 if they change code or data). The area earns a trial at the next step only if
          the low end of the 95% interval on pass^{k} clears the owner's bar.
        </p>
      </header>

      {!state.promotion && (
        <section>
          {!ready && (
            <p className="notice">
              Draft and review the house rules first. <button className="btn quiet small" onClick={() => go("rules")}>Go to house rules</button>
            </p>
          )}
          {ready && fit.blocked && (
            <p className="notice">
              Your review differs from the recorded one, so there is no recorded run of it. Add a key to run it live, or use the recorded review on the
              house rules page. <button className="btn quiet small" onClick={openSettings}>Add a key</button>
            </p>
          )}
          {ready && sealed?.retired && (
            <p className="notice seal">This sealed slice already decided a promotion. Reset the demo to start over with a fresh vault.</p>
          )}
          {ready && !fit.blocked && !sealed?.retired && (
            <div className="actions">
              <button className="btn" onClick={() => void session.promotionTest(k)} disabled={state.busy !== null}>
                Open the sealed months and run the test
              </button>
              <span className="small muted">
                {state.dataset.sealed} cases × {k} tries in batches of 25 = {calls} calls to {state.config.model}.
                {live && !fit.matches && perCall !== null ? ` About ${usd(perCall * calls)} at list price.` : " Replayed from the recording."}
              </span>
            </div>
          )}
          <p className="small muted" style={{ marginTop: 12 }}>Opening the slice retires it, even if the run stops partway. Each slice decides one promotion.</p>
        </section>
      )}

      {state.promotion && <Results />}
    </>
  );
}

function Results() {
  const { session, state, go } = useDemo();
  const p = state.promotion;
  const [bar, setBar] = useState(state.area.bar);
  const [peek, setPeek] = useState<string | null>(null);
  if (!p) return null;
  const outcome = session.promotionOutcome(bar);
  const stats = outcome?.stats;
  if (!outcome || !stats) return null;
  const misses = p.results.filter((r) => r.correct < p.triesPerCase).sort((a, b) => a.correct - b.correct);
  const noisy = misses.filter((m) => session.provenance(m.caseId)?.labelNoise).length;

  return (
    <>
      <section>
        <div className={`verdict-banner ${outcome.kind === "earns_trial" ? "earns" : "stays"}`}>
          <h2>{outcome.kind === "earns_trial" ? `Earns a trial at “${STEP_LABELS[outcome.to]}”` : "Stays at “Drafts for you”"}</h2>
          <ul>{outcome.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
        </div>
        <div className="bar-control">
          <label htmlFor="bar"><strong>Owner's bar</strong> for the lower bound</label>
          <input id="bar" type="range" min={0.7} max={0.99} step={0.01} value={bar} onChange={(e) => setBar(Number(e.target.value))} onMouseUp={() => session.setBar(bar)} onKeyUp={() => session.setBar(bar)} onTouchEnd={() => session.setBar(bar)} />
          <span>{fmt(bar, 2)}</span>
          <span className="small muted">Moving it recomputes the decision from the same results. No new calls.</span>
        </div>
      </section>

      <section>
        <dl className="facts">
          <div><dt>pass^1 (per-try accuracy)</dt><dd>{pct(stats.pass1)}</dd></div>
          <div><dt>pass^{stats.k} (right every time)</dt><dd>{pct(stats.passK)}</dd></div>
          <div><dt>Low end of 95% interval</dt><dd>{pct(stats.passKLower95)}</dd></div>
          <div><dt>Cases right on all {stats.k}</dt><dd>{stats.allRight} of {stats.cases}</dd></div>
        </dl>
      </section>

      <section>
        <div className="section-head">
          <h2>Consistency falls as k grows</h2>
          <span className="small muted">Same results, two readings</span>
        </div>
        <PassCurve counts={p.results.map((r) => r.correct)} tries={p.triesPerCase} bar={bar} k={stats.k} />
        <p className="small muted" style={{ marginTop: 8 }}>
          pass@k counts a case if any of k tries was right, which suits a coding agent that keeps the one passing attempt. An agent that acts on every
          case needs pass^k, the share it gets right every time.
        </p>
      </section>

      <section>
        <div className="section-head">
          <h2>{misses.length} cases missed at least once</h2>
          <span className="small muted">{noisy > 0 ? `${noisy} of them are cases where the team's own record broke its policy` : ""}</span>
        </div>
        {misses.length > 0 && (
          <table className="grid">
            <thead>
              <tr><th>Case</th><th>Tries</th><th>Team did</th><th>Claude's answers</th></tr>
            </thead>
            <tbody>
              {misses.slice(0, 40).map((m) => (
                <MissRow key={m.caseId} m={m} tries={p.triesPerCase} noisy={session.provenance(m.caseId)?.labelNoise ?? false} onPeek={() => setPeek(peek === m.caseId ? null : m.caseId)} open={peek === m.caseId} />
              ))}
            </tbody>
          </table>
        )}
      </section>

      {outcome.kind === "earns_trial" && (
        <section className="actions">
          <button className="btn" onClick={() => go("trial")}>Start the trial week</button>
        </section>
      )}
    </>
  );
}

function MissRow({ m, tries, noisy, onPeek, open }: { m: CaseResult; tries: number; noisy: boolean; onPeek: () => void; open: boolean }) {
  const answers = new Map<string, number>();
  for (const d of m.tries) {
    const key = d?.action ? ACTION_SHORT[d.action] : "no answer";
    answers.set(key, (answers.get(key) ?? 0) + 1);
  }
  return (
    <>
      <tr>
        <td><button className="btn quiet small" onClick={onPeek} aria-expanded={open}>{m.caseId}</button></td>
        <td>
          <span className="tries" aria-label={`${m.correct} of ${tries} right`}>
            {m.tries.map((d, i) => <i key={i} className={d && (d.action === m.expected.action || (d.action === "escalate" && m.expected.personDecided)) ? "" : "miss"} />)}
          </span>{" "}
          {m.correct}/{tries}
        </td>
        <td>
          {ACTION_SHORT[m.expected.action]}
          {m.expected.personDecided ? " (person)" : ""}
          {noisy && <div className="small muted">Team mistake in the record</div>}
        </td>
        <td className="small">{[...answers].map(([a, n]) => `${a} ×${n}`).join(", ")}</td>
      </tr>
      {open && (
        <tr>
          <td colSpan={4}>
            <CasePeek id={m.caseId} />
            <p className="small muted" style={{ marginTop: 6 }}>Claude's reason on its first try: {m.tries[0]?.reason}</p>
          </td>
        </tr>
      )}
    </>
  );
}
