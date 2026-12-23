import { FAILED_PAYMENTS } from "../../onboarding/company";
import { recommend } from "../../onboarding/recommend";
import { useDemo } from "../context";
import { auditDone, ranking } from "../setup";
import { int } from "../format";
import { AreaTable } from "./AreaTable";
import { Gate } from "./Gate";

export function StartView() {
  const { session, state, setup, dispatch, go } = useDemo();
  if (!auditDone(setup)) return <Gate title="Where to start" need="Claude needs the audit before it can suggest an area." to="audit" action="Go to the audit" />;

  const ranked = ranking(setup);
  const pick = recommend(ranked);
  const isFailedPayments = pick?.area.id === FAILED_PAYMENTS;
  // From the generated history the next steps use, training months only.
  const training = session.trainingCases();
  const recent = training.filter((c) => c.case.month > training.reduce((m, x) => Math.max(m, x.case.month), 0) - 3);
  const perMonth = recent.reduce((s, c) => s + c.case.invoice.amountUsd, 0) / 3;
  const biggest = [...ranked].filter((r) => r.missing.length === 0).sort((a, b) => b.area.hoursPerWeek - a.area.hoursPerWeek)[0];

  return (
    <>
      <header className="page-head">
        <h1>{pick ? `Start with ${pick.area.name.toLowerCase()}` : "Nothing is ready to start yet"}</h1>
        <p>
          {pick
            ? "It's the one area that passes all four checks. Claude can be tested on it against what the team did, before it touches a customer."
            : "No area passes all four checks. Open an area below to see what it's missing."}
        </p>
      </header>

      {isFailedPayments && (
        <section className="reasons">
          <div>
            <h3>There's an answer key</h3>
            <p>The team handled {int(state.dataset.training + state.dataset.sealed)} failed payments over 18 months, and each one records what they did. Claude can learn from the first 15 months and be tested on the last 3.</p>
          </div>
          <div>
            <h3>The result is in dollars</h3>
            <p>About ${int(Math.round(perMonth / 1000) * 1000)} in invoices fails at least once each month. A holdout shows how much more comes back with Claude working on it.</p>
          </div>
          <div>
            <h3>It won't save much time</h3>
            <p>Failed payments take about {pick.area.hoursPerWeek} hours a week.{biggest && biggest.area.id !== pick.area.id ? ` The largest area here, ${biggest.area.name.toLowerCase()}, takes ${biggest.area.hoursPerWeek}, but it can't be scored fairly yet.` : ""} Going first here earns the trust that the bigger areas need.</p>
          </div>
        </section>
      )}

      <section>
        <div className="section-head">
          <h2>Every area Claude looked at</h2>
          <span className="small muted">Select an area to see why it passed or didn't</span>
        </div>
        <AreaTable ranked={ranked} pickId={pick?.area.id} />
        <p className="small muted" style={{ marginTop: 8 }}>
          The areas are simulated, and the scoring is real code. “Enough cases” asks if an agent that's right 95% of the time could clear a bar of{" "}
          {setup.bar.toFixed(2)} on three sealed months. Prices, hiring, pay and firing were never scored, because they stay with people.
        </p>
      </section>

      {isFailedPayments && (
        <section className="actions">
          <button className="btn" onClick={() => { dispatch({ type: "accept" }); go("plan"); }}>Plan failed payments</button>
          <span className="small muted">Nothing runs until the plan is signed.</span>
        </section>
      )}
    </>
  );
}
