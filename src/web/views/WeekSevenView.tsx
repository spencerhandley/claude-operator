import type { ReactNode } from "react";
import { COMPANY } from "../../data/fernhill";
import { liveCheck } from "../../core/ladder";
import { PEOPLE, WEEK_SEVEN } from "../../onboarding/company";
import { readHoldout } from "../../onboarding/recommend";
import { useDemo } from "../context";
import { pct } from "../format";

const pts = (x: number) => `${x > 0 ? "+" : ""}${Math.round(x * 100)}`;

export function WeekSevenView() {
  const { session, state, setup, dispatch, go } = useDemo();
  const { week7 } = setup;
  const stats = session.promotionOutcome()?.stats ?? null;
  const h = readHoldout(WEEK_SEVEN);
  const check = stats ? liveCheck(stats.pass1, WEEK_SEVEN.handled, WEEK_SEVEN.corrections) : null;
  const dana = COMPANY.owner.split(" ")[0];
  const proposed = state.proposed[0];
  // Split by the signed limit, using the invoice sizes in the training history.
  const eligible = session.trainingCases().filter((c) => c.label.action !== "escalate" && c.case.customer.plan !== "enterprise");
  const within = eligible.filter((c) => c.case.invoice.amountUsd <= state.area.amountLimitUsd).length / eligible.length;
  const alone = Math.round(WEEK_SEVEN.handled * within);
  const limit = `$${state.area.amountLimitUsd.toLocaleString("en-US")}`;
  const priya = PEOPLE.billing.name.split(" ")[0];

  return (
    <>
      <header className="page-head">
        <h1>Seven weeks after signing</h1>
        <p>
          Claude has been handling failed payments for {WEEK_SEVEN.weeks} weeks, asking first above {limit}. {dana} hears about it in Slack once a
          week, plus whenever a decision is needed.
        </p>
      </header>

      <section className="slack" aria-label="Slack messages from Claude Operator">
        <div className="slack-head"><strong>Claude Operator</strong><span className="small muted">Direct message to {dana}</span></div>

        <Message time={`${WEEK_SEVEN.date}, 8:02 AM`}>
          <p>
            Good morning. I've handled {WEEK_SEVEN.handled} failed payments since the trial began, and {WEEK_SEVEN.handledRecovered} of them have been paid. I acted alone on{" "}
            {alone} and waited for your approval on the {WEEK_SEVEN.handled - alone} above {limit}. You changed {WEEK_SEVEN.corrections} of my decisions.
          </p>
          <p>
            Payments I handle are recovering at a higher rate than the ones left to the old process. It's too early to say I'm the reason. If the gap
            holds, we'll know in about {h.weeksToGo} weeks.
          </p>
          <p>{priya} started on annual-invoice errors on {PEOPLE.billing.start.split(",")[0]}, as planned. I need two decisions from you.</p>
        </Message>

        <Message time="Decision 1 of 2">
          <p>
            {proposed
              ? `Your change on ${proposed.fromCaseId} became a proposed rule: “${proposed.rule.title}”. Two more cases like it came in, and you gave the same answer both times. Should I follow it from now on?`
              : "Three cards were declined for being used too often in one day. No house rule covers that, so I asked you each time, and you always said to retry the next day. Should I make that a rule?"}
          </p>
          {week7.velocityRule === "open" ? (
            <div className="actions">
              <button className="btn small" onClick={() => dispatch({ type: "week7", patch: { velocityRule: "accepted" } })}>Yes, make it a rule</button>
              <button className="btn quiet small" onClick={() => dispatch({ type: "week7", patch: { velocityRule: "waiting" } })}>Not yet</button>
            </div>
          ) : (
            <Reply>{week7.velocityRule === "accepted"
              ? "Done. It takes effect today, and the next three sealed months will include cases that test it."
              : "Okay. I'll keep asking you about these."}</Reply>
          )}
        </Message>

        <Message time="Decision 2 of 2">
          <p>
            This one is about refunds, which I don't handle. When a customer pays in one currency and their account is in another, your team has refunded
            it two ways: 11 times in the currency they paid, 7 times in the account's currency. Which should be the rule?
          </p>
          {week7.refundRule === "open" ? (
            <div className="actions">
              <button className="btn small" onClick={() => dispatch({ type: "week7", patch: { refundRule: "paid" } })}>Currency they paid in</button>
              <button className="btn quiet small" onClick={() => dispatch({ type: "week7", patch: { refundRule: "account" } })}>Account currency</button>
            </div>
          ) : (
            <Reply>
              Thanks. I've written it down for the team. That was the open question holding refunds back, so I ran the area checks again.{" "}
              <button className="btn quiet small" onClick={() => go("next")}>See the result</button>
            </Reply>
          )}
        </Message>
      </section>

      <section>
        <div className="section-head"><h2>Is it working?</h2><span className="small muted">One in five eligible payments stays on the old process as a holdout</span></div>
        <table className="grid">
          <thead><tr><th>Group</th><th className="num">Failed payments</th><th className="num">Paid since</th><th className="num">Recovery rate</th></tr></thead>
          <tbody>
            <tr><td>Handled by Claude</td><td className="num">{WEEK_SEVEN.handled}</td><td className="num">{WEEK_SEVEN.handledRecovered}</td><td className="num">{pct(h.handledRate, 0)}</td></tr>
            <tr><td>Holdout, on the old process</td><td className="num">{WEEK_SEVEN.heldOut}</td><td className="num">{WEEK_SEVEN.heldOutRecovered}</td><td className="num">{pct(h.heldOutRate, 0)}</td></tr>
          </tbody>
        </table>
        <p className="notice small" style={{ marginTop: 12 }}>
          The gap is {pts(h.difference)} points, and the 95% interval runs from {pts(h.low)} to {pts(h.high)}. {h.callable ? "That's enough to call it." : "It includes zero, so Claude doesn't claim the money yet."}
        </p>
      </section>

      <section>
        <div className="section-head"><h2>Has it earned the step for good?</h2></div>
        {stats && check ? (
          <p>
            In your promotion test, Claude was right on all {stats.k} tries for {stats.allRight} of {stats.cases} sealed cases. That predicts at most{" "}
            {check.maxErrorsInside} mistakes in {check.decisions} live decisions, and {dana} has changed {check.errors}.{" "}
            {check.inside ? `The trial continues until ${check.sampleNeeded.toLocaleString("en-US")} decisions, enough to notice if mistakes had doubled.` : "That's over the limit, so the area steps back to drafts."}
          </p>
        ) : (
          <div className="notice actions">
            <span>This part compares live mistakes with your promotion test, which hasn't run yet.</span>
            <button className="btn quiet small" onClick={() => go("promotion")}>Go to the promotion test</button>
          </div>
        )}
      </section>

      <section>
        <div className="section-head"><h2>Stop it at any time</h2></div>
        <div className="actions">
          <button className={week7.paused ? "btn" : "btn quiet"} aria-pressed={week7.paused} onClick={() => dispatch({ type: "week7", patch: { paused: !week7.paused } })}>
            {week7.paused ? "Resume" : "Pause everything"}
          </button>
          <span className="small muted" role="status">
            {week7.paused ? `Paused. New failed payments go to ${dana}'s queue, and scheduled retries are on hold.` : "Pausing sends new cases to the team right away."}
          </span>
        </div>
      </section>

      <section className="actions"><button className="btn" onClick={() => go("next")}>Look for the next area</button></section>
    </>
  );
}

function Message({ time, children }: { time: string; children: ReactNode }) {
  return <div className="message"><span className="small muted">{time}</span>{children}</div>;
}

function Reply({ children }: { children: ReactNode }) {
  return <p className="reply" role="status">{children}</p>;
}
