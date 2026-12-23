import { useEffect } from "react";
import { COMPANY } from "../../data/fernhill";
import { K_FOR_TIER } from "../../core/ladder";
import { GOALS, MAX_GOALS, OFF_LIMITS, PEOPLE } from "../../onboarding/company";
import { useDemo } from "../context";
import { planSigned } from "../setup";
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

  if (!setup.accepted) return <Gate title="The plan" need="The plan covers the area you choose to start with." to="start" action="See where to start" />;
  const { billing } = PEOPLE;

  return (
    <>
      <header className="page-head">
        <h1>The plan for failed payments</h1>
        <p>Leaders set the goal, the limits and what happens to the people involved. Claude starts once both of them have signed.</p>
      </header>

      <section>
        <div className="section-head"><h2>What should Fernhill get out of this?</h2><span className="small muted">Pick up to {MAX_GOALS}</span></div>
        <ul className="goals">
          {GOALS.map((g) => {
            const on = setup.goals.includes(g.id);
            return (
              <li key={g.id}>
                <label className="check">
                  <input type="checkbox" checked={on} disabled={locked || (!on && setup.goals.length >= MAX_GOALS)} onChange={() => dispatch({ type: "toggle_goal", id: g.id })} />
                  <span><strong>{g.name}</strong><span className="small muted">{g.now}{g.fits ? "" : ". Failed payments won't move this one"}</span></span>
                </label>
              </li>
            );
          })}
        </ul>
      </section>

      <section>
        <div className="section-head"><h2>Limits</h2><span className="small muted">{underway ? "Fixed, because the promotion test or trial has already run. Reset the demo to change them." : "These two carry into the working steps"}</span></div>
        <div className="limits">
          <div className="field">
            <label htmlFor="plan-limit">Claude can act alone on invoices under</label>
            <select id="plan-limit" value={underway ? state.area.amountLimitUsd : setup.amountLimitUsd} disabled={locked || underway} onChange={(e) => dispatch({ type: "set_limit", usd: Number(e.target.value) })}>
              {LIMITS.map((v) => <option key={v} value={v}>${v.toLocaleString("en-US")}</option>)}
            </select>
            <span className="hint">Anything larger waits for {COMPANY.owner.split(" ")[0]}. The gateway enforces this in the trial week.</span>
          </div>
          <div className="field">
            <label htmlFor="plan-bar">It has to be right every time on at least</label>
            <select id="plan-bar" value={underway ? state.area.bar : setup.bar} disabled={locked || underway} onChange={(e) => dispatch({ type: "set_bar", bar: Number(e.target.value) })}>
              {(BARS.includes(state.area.bar) || !underway ? BARS : [...BARS, state.area.bar]).map((v) => <option key={v} value={v}>{Math.round(v * 100)}% of cases</option>)}
            </select>
            <span className="hint">Measured at the low end of what's likely, with {K_FOR_TIER[state.area.tier]} tries per case. The promotion test uses this bar.</span>
          </div>
        </div>
        <p style={{ marginTop: 16 }}><strong>Off limits, whatever the score:</strong> {OFF_LIMITS.map((o, i) => (i === 0 ? o : o.charAt(0).toLowerCase() + o.slice(1))).join(", ")}.</p>
      </section>

      <section>
        <div className="section-head"><h2>Who is affected</h2></div>
        <table className="grid">
          <thead><tr><th>Person</th><th>Today</th><th>Next job</th><th>Starts</th></tr></thead>
          <tbody>
            <tr>
              <td><strong>{billing.name}</strong><div className="small muted">{billing.role}</div></td>
              <td>{billing.today}</td><td>{billing.next}</td><td>{billing.start}</td>
            </tr>
          </tbody>
        </table>
        <p className="small muted" style={{ marginTop: 8 }}>{billing.name.split(" ")[0]} keeps the same pay, grade and hours for at least 12 months.</p>
      </section>

      <section>
        <div className="section-head"><h2>Before the trial week</h2></div>
        <ul className="observations">
          <li>Engineering signs the payment webhook that the security baseline flagged.</li>
          <li>Claude drafts the house rules, and {COMPANY.owner.split(",")[0]} reviews each one.</li>
          <li>Claude passes a test on three months it has never seen.</li>
        </ul>
      </section>

      <section>
        <div className="section-head"><h2>Signatures</h2></div>
        <div className="signatures">
          <Signature who={COMPANY.owner} what="Owns failed payments and the limits" signed={setup.signed.owner} onSign={() => dispatch({ type: "sign", who: "owner" })} disabled={setup.goals.length === 0} />
          <Signature who={PEOPLE.ceo} what="Signs for the people section" signed={setup.signed.ceo} onSign={() => dispatch({ type: "sign", who: "ceo" })} disabled={setup.goals.length === 0} />
        </div>
        {setup.goals.length === 0 && <p className="small muted" style={{ marginTop: 8 }}>Pick at least one goal first.</p>}
        <div className="actions" style={{ marginTop: 16 }}>
          <button className="btn" onClick={() => go("history")} disabled={!signed}>Teach Claude the area</button>
          {locked && !underway && <button className="btn quiet" onClick={() => dispatch({ type: "reopen_plan" })}>Change the plan</button>}
          <span className="small muted">{signed ? "The next four steps use real model runs." : "Both signatures are needed."}</span>
        </div>
      </section>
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
