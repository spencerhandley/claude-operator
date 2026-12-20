import { useState } from "react";
import type { ReviewedRule } from "../../core/types";
import { MIN_CITED_CASES, evidenceIsClean, type RuleEvidence } from "../../core/evidence";
import { ACTION_SHORT } from "../../core/actions";
import { useDemo, useReplayFit } from "../context";

export function RulesView() {
  const { session, state, live, manifest, go, openSettings } = useDemo();
  const fit = useReplayFit();
  const original = state.draft?.original ?? null;
  const pending = state.reviews.filter((r) => r.verdict === "pending").length;
  const hasDraft = state.draft !== null;

  const draft = () => void session.draft();

  return (
    <>
      <header className="page-head">
        <h1>House rules, drafted from the history</h1>
        <p>
          Claude reads the {state.dataset.training.toLocaleString("en-US")} training cases and writes the rules the team was following, each linked to
          past cases that show it. The owner keeps, edits or strikes each one. Only kept and edited rules go to the promotion test.
        </p>
      </header>

      {!hasDraft && (
        <section>
          <div className="actions">
            <button className="btn" onClick={draft} disabled={state.busy !== null}>Draft house rules</button>
            <span className="small muted">
              One call to {state.config.model} at {state.config.effort.draft} effort, with all {state.dataset.training.toLocaleString("en-US")} training cases in the prompt.
              {live ? "" : " Replayed from the recording."}
            </span>
          </div>
        </section>
      )}

      {hasDraft && (
        <>
          <section>
            <div className="section-head">
              <h2>{state.reviews.length} drafted rules</h2>
              <div className="actions">
                {manifest && original && (
                  <button className="btn quiet small" onClick={() => session.applyRecordedReview(manifest.script, original)}>
                    Use the recorded review
                  </button>
                )}
                <button className="btn quiet small" onClick={() => session.keepRemaining()} disabled={pending === 0}>
                  Keep the {pending} still pending
                </button>
              </div>
            </div>
            {!live && (
              <p className="notice small" style={{ marginBottom: 12 }}>
                Without a key, the next steps replay the recorded review: R6 and R7 edited to state the 24-month line, everything else kept. Review
                however you like; a different set of rules needs a key to test. <button className="btn quiet small" onClick={openSettings}>Add a key</button>
              </p>
            )}
            <ol className="rules">
              {state.reviews.map((r) => (
                <RuleRow key={r.rule.id} reviewed={r} evidence={state.draft?.evidence[r.rule.id]} />
              ))}
            </ol>
          </section>

          {(state.draft?.observations.length ?? 0) > 0 && (
            <section>
              <div className="section-head"><h2>What Claude noticed but left out</h2></div>
              <ul className="observations">
                {state.draft?.observations.map((o) => <li key={o}>{o}</li>)}
              </ul>
            </section>
          )}

          <section className="actions">
            <button className="btn" onClick={() => go("promotion")} disabled={pending > 0}>
              {pending > 0 ? `Review ${pending} more to continue` : "Go to the promotion test"}
            </button>
            {pending === 0 && fit.blocked && <span className="small muted">This rule set differs from the recording, so the test needs a key.</span>}
          </section>
        </>
      )}
    </>
  );
}

function RuleRow({ reviewed, evidence }: { reviewed: ReviewedRule; evidence: RuleEvidence | undefined }) {
  const { session } = useDemo();
  const { rule, verdict, note } = reviewed;
  const [editing, setEditing] = useState(false);
  const [when, setWhen] = useState(rule.when);
  const [then, setThen] = useState(rule.then);
  const [why, setWhy] = useState(note ?? "");
  const [peek, setPeek] = useState<string | null>(null);
  const clean = evidence ? evidenceIsClean(evidence) : true;

  return (
    <li className={`rule${verdict === "struck" ? " struck" : ""}`}>
      <span className="id">{rule.id}</span>
      <div>
        <div className="body">
          <h3>{rule.title}</h3>
          {editing ? (
            <div className="edit-form">
              <label className="small muted" htmlFor={`${rule.id}-when`}>When</label>
              <textarea id={`${rule.id}-when`} rows={2} value={when} onChange={(e) => setWhen(e.target.value)} />
              <label className="small muted" htmlFor={`${rule.id}-then`}>Then</label>
              <input id={`${rule.id}-then`} value={then} onChange={(e) => setThen(e.target.value)} />
              <label className="small muted" htmlFor={`${rule.id}-why`}>Your reason</label>
              <input id={`${rule.id}-why`} value={why} onChange={(e) => setWhy(e.target.value)} />
              <div className="actions">
                <button className="btn small" onClick={() => { session.review(rule.id, "edited", why, { when, then }); setEditing(false); }}>Save edit</button>
                <button className="btn quiet small" onClick={() => setEditing(false)}>Cancel</button>
              </div>
            </div>
          ) : (
            <dl>
              <dt>When</dt><dd>{rule.when}</dd>
              <dt>Then</dt><dd>{rule.then}</dd>
            </dl>
          )}
          <p className="why">{rule.rationale}</p>
        </div>
        {note && <p className="note">Owner: {note}</p>}
        <p className="cites">
          {clean ? `Cites ${evidence?.cited ?? rule.citedCaseIds.length} training cases: ` : `Needs at least ${MIN_CITED_CASES} training cases; cites ${evidence?.cited ?? 0}${evidence?.outsideTraining.length ? `, and ${evidence.outsideTraining.join(", ")} are not training cases` : ""}: `}
          {rule.citedCaseIds.slice(0, 6).map((id, i) => (
            <span key={id}>
              {i > 0 && ", "}
              <button onClick={() => setPeek(peek === id ? null : id)} aria-expanded={peek === id}>{id}</button>
            </span>
          ))}
          {rule.citedCaseIds.length > 6 && ` and ${rule.citedCaseIds.length - 6} more`}
        </p>
        {peek && <CasePeek id={peek} />}
      </div>
      <div className="verdicts" role="group" aria-label={`Verdict for ${rule.id}`}>
        <button aria-pressed={verdict === "kept"} onClick={() => session.review(rule.id, "kept")}>Keep</button>
        <button aria-pressed={verdict === "edited"} onClick={() => setEditing(true)}>Edit</button>
        <button aria-pressed={verdict === "struck"} onClick={() => session.review(rule.id, "struck")}>Strike</button>
      </div>
    </li>
  );
}

export function CasePeek({ id }: { id: string }) {
  const { session } = useDemo();
  const c = session.caseById(id);
  const label = session.trainingCases().find((lc) => lc.case.id === id)?.label;
  if (!c) return <div className="case-peek">No case {id} in this dataset.</div>;
  return (
    <div className="case-peek">
      <table>
        <tbody>
          <tr><td className="muted">Case</td><td>{c.id}, {c.date}</td></tr>
          <tr><td className="muted">Customer</td><td>{c.customer.plan}, {c.customer.seats} seats, {c.customer.tenureMonths} months, billed {c.customer.billingCycle}</td></tr>
          <tr><td className="muted">Invoice</td><td>${c.invoice.amountUsd.toFixed(2)}, attempt {c.invoice.attempt}, {c.invoice.declineCode.replaceAll("_", " ")}</td></tr>
          <tr><td className="muted">Dispute</td><td>{c.context.openDisputeTicket ? "Open ticket" : "None"}</td></tr>
          {c.context.customerNote && <tr><td className="muted">Note</td><td>“{c.context.customerNote}”</td></tr>}
          {label && <tr><td className="muted">Team did</td><td>{ACTION_SHORT[label.action]}{label.personDecided ? ", decided by a person" : ""}</td></tr>}
        </tbody>
      </table>
    </div>
  );
}
