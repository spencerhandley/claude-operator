import { ACTION_SHORT } from "../../core/actions";
import { COMPANY, HISTORY_MONTHS, TRAINING_MONTHS } from "../../data/fernhill";
import { HistoryChart } from "../charts";
import { useDemo } from "../context";
import { int } from "../format";
import { Inspect } from "../Inspect";
import { ACTION_PAST, whatHappened } from "../plain";

export function HistoryView() {
  const { session, state, go } = useDemo();
  const months = session.monthlyCounts();
  const sample = session.trainingCases().slice(-8);
  const sealed = state.vault[0];
  // The most recent example of three different answers.
  const examples = session
    .trainingCases()
    .filter((lc) => lc.label.action !== "escalate" && !session.provenance(lc.case.id)?.labelNoise)
    .toReversed()
    .filter((lc, i, all) => all.findIndex((x) => x.label.action === lc.label.action) === i)
    .slice(0, 3);
  return (
    <>
      <header className="page-head">
        <h1>Claude learns from what your team already did</h1>
        <p>
          Your team has handled {int(state.dataset.training + state.dataset.sealed)} failed payments in the last {HISTORY_MONTHS} months. Claude studies the first {TRAINING_MONTHS} months to learn how you do
          it. We keep the last {HISTORY_MONTHS - TRAINING_MONTHS} months hidden, so we can test it fairly later.
        </p>
      </header>

      <section>
        <ul className="expect">
          <li><span className="n">{int(state.dataset.training)}</span><strong>Payments to learn from</strong><p>Each one shows what went wrong and what your team did.</p></li>
          <li><span className="n">{int(state.dataset.sealed)}</span><strong>Payments kept for the test</strong><p>{sealed?.retired ? "Claude has now taken the test on these." : "Claude hasn't seen these."}</p></li>
        </ul>
      </section>

      <section>
        <h2>A few examples</h2>
        <ul className="plain-list">
          {examples.map((lc) => (
            <li key={lc.case.id}><div><strong>{whatHappened(lc.case)}</strong><p>Your team {ACTION_PAST[lc.label.action]}.</p></div></li>
          ))}
        </ul>
      </section>

      <section className="actions">
        <button className="btn" onClick={() => go("rules")}>See what Claude learned</button>
        <span className="small muted">{COMPANY.name} is a made-up company. From here to the trial week, Claude's answers are real.</span>
      </section>

      <Inspect label="Inspect the records">
        <section>
          <dl className="facts">
            <div><dt>Training cases</dt><dd>{int(state.dataset.training)}</dd></div>
            <div className="seal"><dt>Sealed cases</dt><dd>{int(state.dataset.sealed)}</dd></div>
            <div><dt>Trial week cases</dt><dd>{int(state.dataset.trial)}</dd></div>
            <div><dt>Data seed</dt><dd>{state.dataset.seed}</dd></div>
          </dl>
        </section>

        <section>
          <div className="section-head">
            <h2>Failed payments per month</h2>
            <span className={`tag ${sealed?.retired ? "seal" : "seal"}`}>{sealed?.retired ? "Sealed slice used" : "Sealed slice unread"}</span>
          </div>
          <HistoryChart months={months} opened={sealed?.retired ?? false} />
          <p className="small muted" style={{ marginTop: 8 }}>
            The data is synthetic and generated from a seed. About 2% of past cases carry a team mistake and about 2% of customer notes try to
            instruct the agent, because real history has both. In month 12 the team moved insufficient-funds retries from 3 days to 5.
          </p>
        </section>

        <section>
          <div className="section-head">
            <h2>What a case looks like</h2>
            <span className="small muted">The 8 most recent training cases</span>
          </div>
          <table className="grid">
            <thead>
              <tr><th>Case</th><th>Date</th><th>Plan</th><th className="num">Amount</th><th className="num">Attempt</th><th>Decline</th><th>Team did</th></tr>
            </thead>
            <tbody>
              {sample.map((lc) => (
                <tr key={lc.case.id}>
                  <td>{lc.case.id}</td>
                  <td>{lc.case.date}</td>
                  <td>{lc.case.customer.plan}</td>
                  <td className="num">${lc.case.invoice.amountUsd.toFixed(2)}</td>
                  <td className="num">{lc.case.invoice.attempt}</td>
                  <td>{lc.case.invoice.declineCode.replaceAll("_", " ")}</td>
                  <td>{ACTION_SHORT[lc.label.action]}{lc.label.personDecided ? " (person)" : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section>
          <div className="section-head"><h2>Who has opened the sealed months</h2></div>
          {state.vaultLog.length === 0 ? (
            <p className="muted">No one yet. The rule writer is handed a view that holds only the training months, so it can't reach them.</p>
          ) : (
            <ul className="observations">
              {state.vaultLog.map((a) => (
                <li key={a.at}>{new Date(a.at).toLocaleTimeString("en-US")}: {a.cases} cases opened to {a.purpose}. The slice is now retired.</li>
              ))}
            </ul>
          )}
        </section>
      </Inspect>
    </>
  );
}
