import { REFUNDS } from "../../onboarding/company";
import { useDemo } from "../context";
import { rerank } from "../setup";
import { AreaTable } from "./AreaTable";
import { Inspect } from "../Inspect";

export function NextAreaView() {
  const { state, setup, dispatch, go, reset } = useDemo();
  const { ranked, next } = rerank(setup);
  const settled = setup.week7.refundRule !== "open";
  const paused = setup.week7.paused;
  const refundsNext = next?.area.id === REFUNDS;

  return (
    <>
      <header className="page-head">
        <h1>{refundsNext ? "Refunds can go next" : next ? `${next.area.name} can go next` : settled ? "Nothing else is ready yet" : "Refunds are almost ready"}</h1>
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
          {paused ? (
            <div className="actions">
              <button className="btn" onClick={() => go("week7")}>Go to the pause button</button>
              <span className="small muted">Claude is paused, so it isn't watching anything. Resume it to {setup.refundsStarted ? "carry on" : "start"} with refunds.</span>
            </div>
          ) : setup.refundsStarted ? (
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
          <li><div><strong>Failed payments</strong><p>{paused ? "Paused. Your team is handling these." : "Claude handles these and asks you about the large ones."}</p></div></li>
          <li><div><strong>Refunds</strong><p>{setup.refundsStarted ? (paused ? "Paused. Your team handles these." : "Claude is watching and learning.") : "Your team handles these."}</p></div></li>
          <li><div><strong>Prices, hiring, pay and firing</strong><p>Always up to people. Claude never does these.</p></div></li>
        </ul>
      </section>

      {setup.refundsStarted && (
        <section className="guide">
          <h2>That's the whole demo</h2>
          <p>Refunds now go through the same steps: your limits, your house rules, a test on past work and a trial week.</p>
          <div className="actions">
            <button className="btn quiet" onClick={() => go("calls")}>See what the AI costs</button>
            <button className="btn quiet" onClick={reset} disabled={state.busy !== null}>Start over</button>
          </div>
        </section>
      )}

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
