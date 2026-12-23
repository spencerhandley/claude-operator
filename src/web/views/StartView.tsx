import { FAILED_PAYMENTS } from "../../onboarding/company";
import { recommend } from "../../onboarding/recommend";
import { useDemo } from "../context";
import { auditDone, ranking } from "../setup";
import { int } from "../format";
import { AreaTable } from "./AreaTable";
import { Inspect } from "../Inspect";
import { Gate } from "./Gate";

export function StartView() {
  const { session, state, setup, dispatch, go } = useDemo();
  if (!auditDone(setup)) return <Gate title="Where to start" need="Claude needs to look around before it can suggest a job." to="audit" action="Let Claude look around" />;

  const ranked = ranking(setup);
  const pick = recommend(ranked);
  const isFailedPayments = pick?.area.id === FAILED_PAYMENTS;
  // From the generated history the next steps use, training months only.
  const training = session.trainingCases();
  const recent = training.filter((c) => c.case.month > training.reduce((m, x) => Math.max(m, x.case.month), 0) - 3);
  const perMonth = recent.reduce((s, c) => s + c.case.invoice.amountUsd, 0) / 3;

  const others = (
    <section>
      <div className="section-head">
        <h2>Every job Claude looked at</h2>
        <span className="small muted">Select one to see why it passed or didn't</span>
      </div>
      <AreaTable ranked={ranked} pickId={pick?.area.id} />
      <p className="small muted" style={{ marginTop: 8 }}>
        The jobs are simulated, and the scoring is real code. “Enough examples” asks if an agent that's right 95% of the time could clear a bar of{" "}
        {setup.bar.toFixed(2)} on three sealed months. Prices, hiring, pay and firing were never scored, because they stay with people.
      </p>
    </section>
  );

  return (
    <>
      <header className="page-head">
        <h1>{pick ? `Start with ${pick.area.name.toLowerCase()}` : "Nothing is ready to start yet"}</h1>
        <p>
          {isFailedPayments
            ? "When a customer's card is declined, someone on your team decides whether to try again, email the customer or step in. Claude can learn to do that."
            : pick
              ? "It's the safest of the jobs Claude looked at."
              : "None of the jobs Claude looked at is a safe place to start. Each one below shows what it's missing."}
        </p>
      </header>

      {isFailedPayments && (
        <>
          <section className="reasons">
            <div>
              <h3>You can test it first</h3>
              <p>Your team has handled {int(state.dataset.training + state.dataset.sealed)} of these and kept a record of each one. We can check Claude's choices against theirs before it touches a customer.</p>
            </div>
            <div>
              <h3>You'll see it in dollars</h3>
              <p>About ${int(Math.round(perMonth / 1000) * 1000)} in payments fails each month. You'll be able to see how much more of it comes in.</p>
            </div>
            <div>
              <h3>It's a small job</h3>
              <p>It takes your team about {pick.area.hoursPerWeek} hours a week, so it won't free up much time. It lets you see how Claude works before you hand it anything bigger.</p>
            </div>
          </section>
          <section className="actions">
            <button className="btn" onClick={() => { dispatch({ type: "accept" }); go("plan"); }}>Start with failed payments</button>
            <span className="small muted">Nothing runs until you approve a plan.</span>
          </section>
        </>
      )}

      {pick ? <Inspect label="Inspect how Claude chose">{others}</Inspect> : others}
    </>
  );
}
