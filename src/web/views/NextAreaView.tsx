import { STEP_LABELS } from "../../core/ladder";
import { REFUNDS } from "../../onboarding/company";
import { useDemo } from "../context";
import { auditDone, rerank } from "../setup";
import { AreaTable } from "./AreaTable";
import { Gate } from "./Gate";

export function NextAreaView() {
  const { state, setup, dispatch, go } = useDemo();
  if (!auditDone(setup)) return <Gate title="The next area" need="This page reruns the audit's checks, so it needs the audit first." to={setup.connected.length > 0 ? "audit" : "connect"} action="Go back to setup" />;
  const { ranked, next } = rerank(setup);
  const settled = setup.week7.refundRule !== "open";
  const refundsNext = next?.area.id === REFUNDS;

  return (
    <>
      <header className="page-head">
        <h1>{next ? `${next.area.name} can go next` : "Nothing else is ready yet"}</h1>
        <p>
          {next
            ? "Settling the two-currency rule was enough. Past refunds now agree with each other, so there's an answer key to test Claude against."
            : settled
              ? "The refund rule is settled, but no area passes all four checks at the bar in your plan."
              : "Refunds are the closest. The team still handles two-currency orders two different ways, so there's no answer key."}
        </p>
        {!settled && <div><button className="btn quiet small" onClick={() => go("week7")}>Settle the refund rule</button></div>}
      </header>

      <section>
        <div className="section-head"><h2>The checks, run again at week 7</h2></div>
        <AreaTable ranked={ranked} pickId={next?.area.id} />
      </section>

      {refundsNext && (
        <section>
          {setup.refundsStarted ? (
            <p className="notice ok">
              Refunds start at “{STEP_LABELS.watching}”, where Claude logs what it would do and nothing runs. They get their own owner, house rules,
              sealed months and promotion test. Doing well on failed payments doesn't count toward any of that.
            </p>
          ) : (
            <div className="actions">
              <button className="btn" onClick={() => dispatch({ type: "start_refunds" })}>Start refunds at “{STEP_LABELS.watching}”</button>
              <span className="small muted">A new area needs its own signed plan.</span>
            </div>
          )}
        </section>
      )}

      <section>
        <div className="section-head"><h2>Where each area sits</h2></div>
        <table className="grid">
          <thead><tr><th>Area</th><th>Step</th><th>What moves it</th></tr></thead>
          <tbody>
            <tr><td>Failed payments</td><td>{STEP_LABELS.handles}, on trial</td><td>Enough live decisions inside the predicted error rate, then the owner's yes</td></tr>
            {setup.refundsStarted && <tr><td>Refund requests</td><td>{STEP_LABELS.watching}</td><td>House rules, then its own promotion test</td></tr>}
            <tr><td>Prices, hiring, pay and firing</td><td>{STEP_LABELS.off_limits}</td><td>Nothing. No score changes this</td></tr>
          </tbody>
        </table>
      </section>

      <section className="actions">
        <button className="btn quiet" onClick={() => go(state.promotion ? "promotion" : "history")}>{state.promotion ? "Back to the promotion test" : "Try the working steps"}</button>
        <button className="btn quiet" onClick={() => go("calls")}>See what the model calls cost</button>
      </section>
    </>
  );
}
