import { COMPANY } from "../../data/fernhill";
import { K_FOR_TIER } from "../../core/ladder";
import { OFF_LIMITS, PEOPLE } from "../../onboarding/company";
import { useDemo } from "../context";
import { planSigned } from "../setup";
import { Inspect } from "../Inspect";

const BARS = [0.8, 0.85, 0.9];
const LIMITS = [100, 250, 500, 1000];
/** How long the made-up CEO takes to approve. */
const CEO_MS = 1400;

export function PlanView() {
  const { state, setup, dispatch, go } = useDemo();
  const signed = planSigned(setup);
  const locked = setup.signed.owner || setup.signed.ceo;
  const underway = state.promotion !== null || state.trial !== null;

  const maya = PEOPLE.ceo.split(" ")[0];
  const sign = () => {
    dispatch({ type: "sign", who: "owner" });
    setTimeout(() => dispatch({ type: "sign", who: "ceo" }), CEO_MS);
  };
  const { billing } = PEOPLE;
  const first = billing.name.split(" ")[0];

  return (
    <>
      <header className="page-head">
        <h1>Set your limits for Claude</h1>
        <p>You decide what Claude can do by itself with failed payments. You can keep our suggestions or change them.</p>
      </header>

      <section>
        <div className="section-head"><h2>How much can Claude do by itself?</h2>{underway && <span className="small muted">Fixed, because the test has already run. Reset the demo to change this.</span>}</div>
        <div className="limits">
          <div className="field">
            <label htmlFor="plan-limit">Claude can act by itself on payments up to</label>
            <select id="plan-limit" value={underway ? state.area.amountLimitUsd : setup.amountLimitUsd} disabled={locked || underway} onChange={(e) => dispatch({ type: "set_limit", usd: Number(e.target.value) })}>
              {LIMITS.map((v) => <option key={v} value={v}>${v.toLocaleString("en-US")}</option>)}
            </select>
            <span className="hint">It asks you first about anything larger.</span>
          </div>
          <div className="field">
            <label htmlFor="plan-bar">To pass the test, it must match your team on</label>
            <select id="plan-bar" value={underway ? state.area.bar : setup.bar} disabled={locked || underway} onChange={(e) => dispatch({ type: "set_bar", bar: Number(e.target.value) })}>
              {(BARS.includes(state.area.bar) || !underway ? BARS : [...BARS, state.area.bar]).map((v) => <option key={v} value={v}>{Math.round(v * 100)}% of past payments</option>)}
            </select>
            <span className="hint">We suggest 85%. If it falls short, it keeps asking you every time.</span>
          </div>
        </div>
        <p style={{ marginTop: 16 }}><strong>Claude can never do these:</strong> {OFF_LIMITS.map((o) => o.charAt(0).toLowerCase() + o.slice(1)).join(", ")}.</p>
      </section>

      <section>
        <h2>What this means for your team</h2>
        <p style={{ marginTop: 8 }}>
          {billing.name}, your billing specialist, spends about 9 hours a week on failed payments. With some of
          that time back, {first} could focus on {billing.next.charAt(0).toLowerCase() + billing.next.slice(1)}.
        </p>
      </section>

      <section>
        <h2>{signed ? "You've both signed" : "Sign to get started"}</h2>
        <p style={{ marginTop: 8 }}>In this demo you're {COMPANY.owner.split(",")[0]}, who runs billing. {maya}, your CEO, approves it too, because it changes how your team works.</p>
        <div className="signatures" style={{ marginTop: 16 }}>
          <Signature who={COMPANY.owner} signed={setup.signed.owner} waiting="Your signature" />
          <Signature who={PEOPLE.ceo} signed={setup.signed.ceo} waiting={setup.signed.owner ? `Waiting for ${maya}…` : "Gets this after you sign"} />
        </div>
        <div className="actions" style={{ marginTop: 16 }}>
          {signed ? (
            <button className="btn" onClick={() => go("history")}>Teach Claude the job</button>
          ) : (
            <button className="btn" onClick={sign} disabled={locked}>Sign and send to {maya}</button>
          )}
          {signed && !underway && <button className="btn quiet" onClick={() => dispatch({ type: "reopen_plan" })}>Change the limits</button>}
        </div>
      </section>

      <Inspect label="Inspect how these limits are enforced">
        <section>
          <ul className="observations">
            <li>The dollar limit is checked by separate code that every action passes through. Claude can't change it or go around it.</li>
            <li>In the test, Claude decides each past payment {K_FOR_TIER[state.area.tier]} times, and a payment counts only if it's right every time.</li>
            <li>The score is then taken at the low end of its 95% interval, so a lucky run can't pass.</li>
            <li>The trial week can't start until engineering has the billing gap that Claude found.</li>
          </ul>
        </section>
      </Inspect>
    </>
  );
}

function Signature({ who, signed, waiting }: { who: string; signed: boolean; waiting: string }) {
  return (
    <div className={signed ? "signature signed" : "signature"} role="status">
      <strong>{who}</strong>
      {signed ? <span className="signed-name">{who.split(",")[0]}</span> : <span className="small muted">{waiting}</span>}
    </div>
  );
}
