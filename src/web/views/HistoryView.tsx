import { ACTION_SHORT } from "../../core/actions";
import { COMPANY, TRAINING_MONTHS } from "../../data/fernhill";
import { HistoryChart } from "../charts";
import { useDemo } from "../context";
import { int } from "../format";

export function HistoryView() {
  const { session, state, go } = useDemo();
  const months = session.monthlyCounts();
  const sample = session.trainingCases().slice(-8);
  const sealed = state.vault[0];
  return (
    <>
      <header className="page-head">
        <h1>Can Claude take over failed payments at {COMPANY.name}?</h1>
        <p>
          {COMPANY.name} is a fictional 240-person software company. The setup before this step is simulated. From here on, every answer comes
          from a real model run. The billing team has 18 months of failed payments on record, each with what
          the team did about it. Claude learns the team's rules from the first {TRAINING_MONTHS} months. The last 3 are sealed: nothing reads
          them until a promotion test, and that test opens them once.
        </p>
      </header>

      <section>
        <dl className="facts">
          <div><dt>Training cases</dt><dd>{int(state.dataset.training)}</dd></div>
          <div className="seal"><dt>Sealed cases</dt><dd>{int(state.dataset.sealed)}</dd></div>
          <div><dt>Trial week cases</dt><dd>{int(state.dataset.trial)}</dd></div>
          <div><dt>Seed</dt><dd>{state.dataset.seed}</dd></div>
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

      <section className="actions">
        <button className="btn" onClick={() => go("rules")}>Draft the house rules</button>
      </section>
    </>
  );
}
