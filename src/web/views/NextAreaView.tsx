import { REFUNDS } from "../../onboarding/company";
import { useDemo } from "../context";
import { auditDone, rerank } from "../setup";
import { AreaTable } from "./AreaTable";
import { Inspect } from "../Inspect";
import { Gate } from "./Gate";

export function NextAreaView() {
  const { setup, dispatch, go } = useDemo();
  if (!auditDone(setup)) return <Gate title="What's next" need="Claude needs to look around your company before it can suggest what's next." to={setup.connected.length > 0 ? "audit" : "connect"} action="Go back to setup" />;
  const { ranked, next } = rerank(setup);
  const settled = setup.week7.refundRule !== "open";
  const refundsNext = next?.area.id === REFUNDS;

  return (
    <>
      <header className="page-head">
        <h1>{refundsNext ? "Refunds can go next" : next ? `${next.area.name} can go next` : "Nothing else is ready yet"}</h1>
        <p>
          {refundsNext
            ? "You settled how to refund orders in two currencies. Your past refunds now follow one rule, so Claude can be tested on them."
            : next
              ? "It's now a safe job to hand over."
              : settled
                ? "The refund rule is settled, but no other job is a safe place to go yet."
                : "Refunds are close. Your team still handles orders in two currencies two different ways, so there's no right answer to test Claude on."}
        </p>
      </header>

      {!settled && <section className="actions"><button className="btn" onClick={() => go("week7")}>Settle the refund rule</button></section>}

      {refundsNext && (
        <section>
          {setup.refundsStarted ? (
            <p className="notice ok">Claude is now watching refunds. It notes what it would do, and your team still does the work.</p>
          ) : (
            <div className="actions">
              <button className="btn" onClick={() => dispatch({ type: "start_refunds" })}>Let Claude watch refunds</button>
              <span className="small muted">It only watches at first. It has to pass its own test before it does anything.</span>
            </div>
          )}
        </section>
      )}

      <section>
        <h2>What Claude does today</h2>
        <ul className="plain-list">
          <li><div><strong>Failed payments</strong><p>Claude handles these and asks you about the large ones.</p></div></li>
          <li><div><strong>Refunds</strong><p>{setup.refundsStarted ? "Claude is watching and learning." : "Your team handles these."}</p></div></li>
          <li><div><strong>Prices, hiring, pay and firing</strong><p>Always up to people. Claude never does these.</p></div></li>
        </ul>
      </section>

      <Inspect label="Inspect how the other jobs compare">
        <section>
          <div className="section-head"><h2>The checks, run again at week 7</h2></div>
          <AreaTable ranked={ranked} pickId={next?.area.id} />
          <p className="small muted" style={{ marginTop: 8 }}>
            Each job gets its own owner, house rules, sealed months and test. Doing well on failed payments doesn't count toward another job.
          </p>
        </section>
      </Inspect>
    </>
  );
}
