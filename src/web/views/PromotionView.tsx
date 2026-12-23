import { useState, type ReactNode } from "react";
import { ACTION_SHORT } from "../../core/actions";
import { K_FOR_TIER, STEP_LABELS, fmt, type PromotionOutcome, type PromotionStats } from "../../core/ladder";
import type { CaseResult } from "../../core/grading";
import { HISTORY_MONTHS, TRAINING_MONTHS } from "../../data/fernhill";
import { useDemo, useReplayFit } from "../context";
import { pct, usd } from "../format";
import { PassCurve } from "../charts";
import { CasePeek } from "./RulesView";

/** Months the test covers: the sealed part of the history. */
const TEST_MONTHS = HISTORY_MONTHS - TRAINING_MONTHS;

export function PromotionView() {
  const { state } = useDemo();
  return state.promotion ? <Results /> : <BeforeTest />;
}

function BeforeTest() {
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
        <h1>Is Claude ready to handle failed payments?</h1>
        <p>
          Find out before it touches a customer. Claude will work through {state.dataset.sealed} failed payments from the last {TEST_MONTHS} months,
          which it hasn't seen, and we'll compare its choices with what your team did. Nothing is charged or sent.
        </p>
      </header>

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
          <p className="notice seal">These months have already been used for a test. Reset the demo to start over.</p>
        )}
        {ready && !fit.blocked && !sealed?.retired && (
          <div className="actions">
            <button className="btn" onClick={() => void session.promotionTest(k)} disabled={state.busy !== null}>Test Claude on past payments</button>
            {live && !fit.matches && perCall !== null && <span className="small muted">Costs about {usd(perCall * calls)} on your API key.</span>}
          </div>
        )}
      </section>

      <Inspect label="Inspect how the test works">
        <section>
          <h2>How the test works</h2>
          <Method k={k} />
          <p className="small muted" style={{ marginTop: 12 }}>
            {state.dataset.sealed} cases × {k} tries in batches of 25 = {calls} calls to {state.config.model}.
            {live && !fit.matches ? "" : " Replayed from the recording."} Opening the sealed months retires them, even if the run stops partway. Each
            slice decides one promotion.
          </p>
        </section>
      </Inspect>
    </>
  );
}

/** A button that opens the evidence under the plain answer. */
function Inspect({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <section className="inspect-toggle">
        <button className="btn quiet" aria-expanded={open} aria-controls="inspect" onClick={() => setOpen(!open)}>{open ? "Hide the details" : label}</button>
      </section>
      <div id="inspect" className="inspect" hidden={!open}>{open && children}</div>
    </>
  );
}

function Method({ k }: { k: number }) {
  return (
    <p className="method">
      Claude decides every sealed case {k} times with the reviewed rules, in a new random batch each time. {k} because mistakes in this area reach a
      customer or move money (8 if one click undoes them, 32 if they change code or data). The area earns a trial at the next step only if the low end
      of the 95% interval on pass^{k} clears the owner's bar.
    </p>
  );
}

function Results() {
  const { session, state, go } = useDemo();
  const p = state.promotion;
  const [bar, setBar] = useState(state.area.bar);
  const outcome = session.promotionOutcome(bar);
  const month = session.forecast(bar);
  const stats = outcome?.stats;
  if (!p || !outcome || !stats || !month) return null;
  const earns = outcome.kind === "earns_trial";
  const misses = p.results.filter((r) => r.correct < p.triesPerCase).sort((a, b) => a.correct - b.correct);
  const noisy = misses.filter((m) => session.provenance(m.caseId)?.labelNoise).length;
  const limit = `$${state.area.amountLimitUsd.toLocaleString("en-US")}`;
  const parts = [
    { n: month.alone, title: "Claude handles alone", text: `It retries the card or emails the customer on invoices of ${limit} or less, and pauses collection when there's a dispute.` },
    {
      n: month.approval,
      title: "Claude asks you first",
      text: earns ? `The invoice is over ${limit}. Claude picks the next step and waits for your yes.` : "Claude picks the next step and waits for your yes.",
    },
    { n: month.person, title: "You decide", text: "Claude passes these to you, such as large accounts and possible fraud." },
  ].filter((x) => x.n > 0);

  return (
    <>
      <header className="page-head">
        <h1>{earns ? "Claude is ready for a trial week" : "Claude isn't ready to work alone yet"}</h1>
        <p>
          It worked through {stats.cases} past failed payments it had never seen. On {stats.allRight} of them it made the same choice as your team, every
          time we asked. {earns ? "That clears the bar you set." : "That falls short of the bar you set, so it will keep drafting and you approve each one."}
        </p>
      </header>

      <section>
        <div className="section-head">
          <h2>What to expect in a typical month</h2>
          <span className="small muted">About {month.payments} failed payments</span>
        </div>
        <ul className="expect">
          {parts.map((x) => (
            <li key={x.title}><span className="n">{x.n}</span><strong>{x.title}</strong><p>{x.text}</p></li>
          ))}
        </ul>
      </section>

      <section>
        <h2>When Claude gets one wrong</h2>
        <ul className="observations">
          {misses.length > 0 && (
            <li>
              {earns ? `Expect about ${Math.max(1, Math.round(misses.length / TEST_MONTHS))} choices a month that differ from what your team would do. ` : ""}
              There were {misses.length} in the {TEST_MONTHS} months we tested
              {noisy > 0 ? `, and in ${noisy} of them your team had gone against its own rules.` : "."}
            </li>
          )}
          <li>You see every choice with its reason, and you can change any of them.</li>
          {earns && <li>If Claude makes more mistakes than this test predicts, it goes back to asking you every time.</li>}
        </ul>
      </section>

      {earns && (
        <section className="actions">
          <button className="btn" onClick={() => go("trial")}>Start the trial week</button>
        </section>
      )}

      <Inspect label="Inspect how we got here">
        <Evidence bar={bar} setBar={setBar} outcome={outcome} stats={stats} misses={misses} noisy={noisy} />
      </Inspect>
    </>
  );
}

interface EvidenceProps {
  bar: number;
  setBar: (bar: number) => void;
  outcome: PromotionOutcome;
  stats: PromotionStats;
  misses: CaseResult[];
  noisy: number;
}

function Evidence({ bar, setBar, outcome, stats, misses, noisy }: EvidenceProps) {
  const { session, state } = useDemo();
  const [peek, setPeek] = useState<string | null>(null);
  const p = state.promotion;
  if (!p) return null;

  return (
    <>
      <section>
        <h2>How the test works</h2>
        <Method k={stats.k} />
      </section>

      <section>
        <div className={`verdict-banner ${outcome.kind === "earns_trial" ? "earns" : "stays"}`}>
          <h3>{outcome.kind === "earns_trial" ? `Earns a trial at “${STEP_LABELS[outcome.to]}”` : "Stays at “Drafts for you”"}</h3>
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
