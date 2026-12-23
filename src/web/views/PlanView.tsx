import { useEffect } from "react";
import { COMPANY } from "../../data/fernhill";
import { K_FOR_TIER } from "../../core/ladder";
import { GOALS, MAX_GOALS, OFF_LIMITS, PEOPLE } from "../../onboarding/company";
import { useDemo } from "../context";
import { planSigned } from "../setup";
import { Inspect } from "../Inspect";
import { Gate } from "./Gate";

const BARS = [0.8, 0.85, 0.9];
const LIMITS = [100, 250, 500, 1000];

export function PlanView() {
  const { session, state, setup, dispatch, go } = useDemo();
  const signed = planSigned(setup);
  const locked = setup.signed.owner || setup.signed.ceo;
  const underway = state.promotion !== null || state.trial !== null;

  // The signed plan is what the promotion test and the gateway enforce.
  useEffect(() => {
    if (!signed || underway) return;
    session.setBar(setup.bar);
    session.setAmountLimit(setup.amountLimitUsd);
  }, [signed, underway, session, setup.bar, setup.amountLimitUsd]);

  if (!setup.accepted) return <Gate title="Set the ground rules" need="First choose the job Claude starts with." to="start" action="See where to start" />;
  const { billing } = PEOPLE;
  const first = billing.name.split(" ")[0];

  return (
    <>
      <header className="page-head">
        <h1>Set the ground rules</h1>
        <p>You decide what Claude can do by itself. It starts once you and your CEO have both signed.</p>
      </header>

      <section>
        <div className="section-head"><h2>What do you want out of this?</h2><span className="small muted">Pick up to {MAX_GOALS}</span></div>
        <ul className="goals">
          {GOALS.map((g) => {
            const on = setup.goals.includes(g.id);
            return (
              <li key={g.id}>
                <label className="check">
                  <input type="checkbox" checked={on} disabled={locked || (!on && setup.goals.length >= MAX_GOALS)} onChange={() => dispatch({ type: "toggle_goal", id: g.id })} />
                  <span><strong>{g.name}</strong><span className="small muted">{g.now}{g.fits ? "" : ". Failed payments won't help with this one"}</span></span>
                </label>
              </li>
            );
          })}
        </ul>
      </section>

      <section>
        <div className="section-head"><h2>How much can Claude do by itself?</h2>{underway && <span className="small muted">Fixed, because the test has already run. Reset the demo to change this.</span>}</div>
        <div className="limits">
          <div className="field">
            <label htmlFor="plan-limit">Claude can act by itself on payments up to</label>
            <select id="plan-limit" value={underway ? state.area.amountLimitUsd : setup.amountLimitUsd} disabled={locked || underway} onChange={(e) => dispatch({ type: "set_limit", usd: Number(e.target.value) })}>
              {LIMITS.map((v) => <option key={v} value={v}>${v.toLocaleString("en-US")}</option>)}
            </select>
            <span className="hint">It asks {COMPANY.owner.split(" ")[0]} first about anything larger.</span>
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
        <div className="section-head"><h2>Sign to get started</h2></div>
        <div className="signatures">
          <Signature who={COMPANY.owner} what="Looks after failed payments and these limits" signed={setup.signed.owner} onSign={() => dispatch({ type: "sign", who: "owner" })} disabled={setup.goals.length === 0} />
          <Signature who={PEOPLE.ceo} what="Approves the change for the team" signed={setup.signed.ceo} onSign={() => dispatch({ type: "sign", who: "ceo" })} disabled={setup.goals.length === 0} />
        </div>
        {setup.goals.length === 0 && <p className="small muted" style={{ marginTop: 8 }}>Pick at least one goal first.</p>}
        <div className="actions" style={{ marginTop: 16 }}>
          <button className="btn" onClick={() => go("history")} disabled={!signed}>Teach Claude the job</button>
          {locked && !underway && <button className="btn quiet" onClick={() => dispatch({ type: "reopen_plan" })}>Change the plan</button>}
          <span className="small muted">{signed ? "Next, Claude learns from your past payments." : "Both signatures are needed."}</span>
        </div>
      </section>

      <Inspect label="Inspect how these limits are enforced">
        <section>
          <ul className="observations">
            <li>The dollar limit is checked by separate code that every action passes through. Claude can't change it or go around it.</li>
            <li>In the test, Claude decides each past payment {K_FOR_TIER[state.area.tier]} times, and a payment counts only if it's right every time.</li>
            <li>The score is then taken at the low end of its 95% interval, so a lucky run can't pass.</li>
            <li>Before the trial week, engineering has to fix the open billing gap that Claude found.</li>
          </ul>
        </section>
      </Inspect>
    </>
  );
}

function Signature({ who, what, signed, onSign, disabled }: { who: string; what: string; signed: boolean; onSign: () => void; disabled: boolean }) {
  const name = who.split(",")[0] ?? who;
  return (
    <div className={signed ? "signature signed" : "signature"}>
      <strong>{who}</strong>
      <span className="small muted">{what}</span>
      {signed ? <span className="signed-name">{name}</span> : <button className="btn quiet small" onClick={onSign} disabled={disabled}>Sign as {name.split(" ")[0]}</button>}
    </div>
  );
}
