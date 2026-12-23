import type { ReactNode } from "react";
import { COMPANY } from "../../data/fernhill";
import { liveCheck } from "../../core/ladder";
import { PEOPLE, WEEK_SEVEN } from "../../onboarding/company";
import { readHoldout } from "../../onboarding/recommend";
import { useDemo } from "../context";
import { pct } from "../format";
import { Inspect } from "../Inspect";
import { plainRule } from "../plain";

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
        <h1>Your Monday update from Claude</h1>
        <p>
          It's seven weeks since you signed, and Claude has been handling failed payments for {WEEK_SEVEN.weeks} of them. You get one message a week, plus one
          whenever it needs you.
        </p>
      </header>

      <section className="slack" aria-label="Slack messages from Claude Operator">
        <div className="slack-head"><strong>Claude Operator</strong><span className="small muted">Direct message to {dana}</span></div>

        <Message time={`${WEEK_SEVEN.date}, 8:02 AM`}>
          <p>
            Good morning. I've handled {WEEK_SEVEN.handled} failed payments so far, and {WEEK_SEVEN.handledRecovered} of them have been paid. I did{" "}
            {alone} by myself and checked with you on the {WEEK_SEVEN.handled - alone} over {limit}. You changed {WEEK_SEVEN.corrections} of my decisions.
          </p>
          <p>
            More of my payments are getting paid than the ones still done the old way. It's too early to say that's because of me. If the difference
            holds, we'll know in about {h.weeksToGo} weeks.
          </p>
          <p>{priya} should have some time back by now. Annual-invoice errors could be a good place to spend it. I have two questions for you.</p>
        </Message>

        <Message time="Question 1 of 2">
          <p>
            {proposed
              ? `You gave me an answer that became a new rule: “${plainRule(proposed.rule).title}”. It came up twice more, and you said the same thing both times. Should I do that from now on?`
              : "Three cards were declined for being used too often in one day. None of your rules cover that, so I asked you each time, and you always said to try again the next day. Should I make that a rule?"}
          </p>
          {week7.velocityRule === "open" ? (
            <div className="actions">
              <button className="btn small" onClick={() => dispatch({ type: "week7", patch: { velocityRule: "accepted" } })}>Yes, make it a rule</button>
              <button className="btn quiet small" onClick={() => dispatch({ type: "week7", patch: { velocityRule: "waiting" } })}>Not yet</button>
            </div>
          ) : (
            <Reply>{week7.velocityRule === "accepted"
              ? "Done. I'll do that from today, and it will be part of my next test."
              : "Okay. I'll keep asking you about these."}</Reply>
          )}
        </Message>

        <Message time="Question 2 of 2">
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
              Thanks. I've written it down for the team. That was the one thing holding refunds back, so I took another look at them.{" "}
              <button className="btn quiet small" onClick={() => go("next")}>See the result</button>
            </Reply>
          )}
        </Message>
      </section>

      <section>
        <h2>Is it working?</h2>
        <ul className="expect" style={{ marginTop: 12 }}>
          <li><span className="n">{pct(h.handledRate, 0)}</span><strong>Paid when Claude handled it</strong><p>{WEEK_SEVEN.handledRecovered} of {WEEK_SEVEN.handled} payments.</p></li>
          <li><span className="n">{pct(h.heldOutRate, 0)}</span><strong>Paid the old way</strong><p>{WEEK_SEVEN.heldOutRecovered} of {WEEK_SEVEN.heldOut} payments.</p></li>
        </ul>
        <p style={{ marginTop: 14 }}>
          {h.callable
            ? "The difference is big enough to be real."
            : "This looks good, but there aren't enough payments yet to rule out luck."}{" "}
          We leave one in five payments to the old way so you can compare.
        </p>
      </section>

      <section>
        <div className="section-head"><h2>You can stop it at any time</h2></div>
        <div className="actions">
          <button className={week7.paused ? "btn" : "btn quiet"} aria-pressed={week7.paused} onClick={() => dispatch({ type: "week7", patch: { paused: !week7.paused } })}>
            {week7.paused ? "Resume" : "Pause everything"}
          </button>
          <span className="small muted" role="status">
            {week7.paused ? `Paused. New failed payments go to ${dana}, and anything Claude had planned is on hold.` : "Your team takes over right away."}
          </span>
        </div>
      </section>

      <section className="actions"><button className="btn" onClick={() => go("next")}>See what's next</button></section>

      <Inspect label="Inspect how we know">
        <section>
          <div className="section-head"><h2>Claude against the old process</h2><span className="small muted">One in five eligible payments stays on the old process as a holdout</span></div>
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
      </Inspect>
    </>
  );
}

function Message({ time, children }: { time: string; children: ReactNode }) {
  return <div className="message"><span className="small muted">{time}</span>{children}</div>;
}

function Reply({ children }: { children: ReactNode }) {
  return <p className="reply" role="status">{children}</p>;
}
