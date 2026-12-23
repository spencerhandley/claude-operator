import { COMPANY } from "../../data/fernhill";
import { K_FOR_TIER } from "../../core/ladder";
import { OFF_LIMITS, PEOPLE } from "../../onboarding/company";
import { useDemo } from "../context";
import { Inspect } from "../Inspect";

const BARS = [0.8, 0.85, 0.9];
const LIMITS = [100, 250, 500, 1000];

export function PlanView() {
  const { session, state, setup, dispatch, go } = useDemo();
  const underway = session.testOpened();

  const { billing } = PEOPLE;
  const first = billing.name.split(" ")[0];

  return (
    <>
      <header className="page-head">
        <h1>Set your limits for Claude</h1>
        <p>
          In this demo you're {COMPANY.owner.split(",")[0]}, who runs billing. You decide what Claude can do by itself with failed payments. You can keep our
          suggestions or change them.
        </p>
      </header>

      <section>
        <div className="section-head"><h2>How much can Claude do by itself?</h2>{underway && <span className="small muted">Fixed, because the test has already run. Reset the demo to change this.</span>}</div>
        <div className="limits">
          <div className="field">
            <label htmlFor="plan-limit">Claude can act by itself on payments up to</label>
            <select id="plan-limit" value={underway ? state.area.amountLimitUsd : setup.amountLimitUsd} disabled={underway} onChange={(e) => dispatch({ type: "set_limit", usd: Number(e.target.value) })}>
              {LIMITS.map((v) => <option key={v} value={v}>${v.toLocaleString("en-US")}</option>)}
            </select>
            <span className="hint">It asks you first about anything larger. If a charge is in dispute, it stops collecting at any amount.</span>
          </div>
          <div className="field">
            <label htmlFor="plan-bar">To pass the test, it must match your team on</label>
            <select id="plan-bar" value={underway ? state.area.bar : setup.bar} disabled={underway} onChange={(e) => dispatch({ type: "set_bar", bar: Number(e.target.value) })}>
              {BARS.map((v) => <option key={v} value={v}>{Math.round(v * 100)}% of past payments</option>)}
            </select>
            <span className="hint">We suggest 85%. Claude has to score a little above it to pass. If it falls short, it keeps asking you every time.</span>
          </div>
        </div>
        <p style={{ marginTop: 16 }}>
          {state.trial ? "Starting the trial week let Claude" : "So far Claude can only look at your tools. Starting the trial week lets it"} retry cards, email customers and pause collection on failed
          payments, within these limits.
        </p>
        <p style={{ marginTop: 8 }}><strong>Claude can never do these:</strong> {OFF_LIMITS.map((o) => o.charAt(0).toLowerCase() + o.slice(1)).join(", ")}.</p>
      </section>

      <section>
        <h2>What this means for your team</h2>
        <p style={{ marginTop: 8 }}>
          {billing.name}, your billing specialist, spends about 9 hours a week on failed payments. With some of
          that time back, {first} could focus on {billing.next.charAt(0).toLowerCase() + billing.next.slice(1)}.
        </p>
      </section>

      <section className="actions">
        <button className="btn" onClick={() => { dispatch({ type: "confirm_limits" }); go("history"); }}>Teach Claude the job</button>
        {!underway && <span className="small muted">You can change these limits until Claude takes its test.</span>}
      </section>

      <Inspect label="Inspect how these limits are enforced">
        <section>
          <ul className="observations">
            <li>The dollar limit is checked by separate code that every action passes through. Claude can't change it or go around it.</li>
            <li>In the test, Claude decides each past payment {K_FOR_TIER[state.area.tier]} times, and a payment counts only if it's right every time.</li>
            <li>The score is then taken at the low end of its 95% interval, so a lucky run is unlikely to pass.</li>
            <li>The trial week can't start until the billing security gap is fixed or in engineering's hands.</li>
          </ul>
        </section>
      </Inspect>
    </>
  );
}
