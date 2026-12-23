import { useEffect, useRef, useState } from "react";
import { MIN_CITED_CASES, evidenceIsClean, type RuleEvidence } from "../../core/evidence";
import { ACTION_CODES, type ReviewedRule } from "../../core/types";
import { ACTION_SHORT, isActionCode } from "../../core/actions";
import { useDemo } from "../context";
import { int, usd } from "../format";
import { Inspect } from "../Inspect";
import { ACTION_PLAIN, listOf, plainRule, recordedPlainRule } from "../plain";

export function RulesView() {
  const { session, state, live, manifest, replay, go, openSettings } = useDemo();
  const original = state.draft?.original ?? null;
  const pending = state.reviews.filter((r) => r.verdict === "pending").length;
  const cost = replay.averageCostUsd("draft_rules", state.config.model);

  // The recorded rules load by themselves. With a key this is a paid call, so it waits for a click.
  useEffect(() => {
    const now = session.getState();
    if (!live && !now.draft && !now.busy) void session.draft();
  }, [session, live]);
  const waiting = !original && !live && state.error === null;

  // The recorded owner settled one thing the history couldn't: the two-year line.
  const script = manifest?.script ?? null;
  const asked = Object.keys(script?.review ?? {});
  const question =
    asked.length > 0 &&
    asked.every((id) => {
      const r = state.reviews.find((x) => x.rule.id === id);
      return r?.verdict === "pending" && recordedPlainRule(r.rule) !== null;
    });
  const askedTitles = listOf(state.reviews.filter((r) => asked.includes(r.rule.id)).map((r) => `“${plainRule(r.rule).title}”`));
  // What was tested is what runs, so the rules stop changing when the test starts.
  const locked = state.vault[0]?.retired ?? false;
  const [reopen, setReopen] = useState(0);
  const answer = () => {
    for (const [id, r] of Object.entries(script?.review ?? {})) session.review(id, r.verdict, r.note, r.edit);
  };
  // Without a key, only the recorded set of rules has a test to replay.
  const offScript =
    !live &&
    state.reviews.some((r) => r.verdict === "struck" || (r.verdict === "edited" && recordedPlainRule(r.rule) === null) || (r.verdict === "kept" && asked.includes(r.rule.id)));

  if (waiting) return null;

  return (
    <>
      <header className="page-head">
        <h1>{original ? "Here's how Claude thinks you handle failed payments" : "What has Claude learned?"}</h1>
        <p>
          {locked
            ? "You approved these rules, and they're the ones Claude was tested on."
            : original
            ? "Claude worked these rules out from what your team did. Change anything that's wrong. It will only follow the rules you approve."
            : `Claude will read all ${int(state.dataset.training)} past payments and write down the rules your team seems to follow, in plain words. Then you check them.`}
        </p>
      </header>

      {!original && (
        <section className="actions">
          <button className="btn" onClick={() => void session.draft()} disabled={state.busy !== null}>{live ? "Write down our rules" : "Try again"}</button>
          {live && cost !== null && <span className="small muted">Costs about {usd(cost)} on your API key.</span>}
        </section>
      )}

      {original && (
        <>
          {question && (
            <section className="guide">
              <h2>Claude has one question</h2>
              <p>
                When a payment keeps failing, your team is more careful with long-time customers. Claude thinks that means two years or more, but no
                past payment falls right on that line. Is two years right? It affects two rules below: {askedTitles}.
              </p>
              <div className="actions">
                <button className="btn" onClick={answer}>Yes, two years</button>
                <button className="btn quiet" onClick={() => setReopen(reopen + 1)}>No, let me change it</button>
              </div>
            </section>
          )}

          <section>
            <ol className="rules">
              {state.reviews.map((r) => (
                <RuleRow key={r.rule.id} reviewed={r} evidence={state.draft?.evidence[r.rule.id]} openEdit={question && asked.includes(r.rule.id) ? reopen : 0} locked={locked} />
              ))}
            </ol>
          </section>

          {offScript && (
            <section>
              <p className="notice small">
                You changed the rules, and this demo only has a recorded test of the original ones. You can go back to those, or add an API key to test
                yours.{" "}
                {script && <button className="btn quiet small" onClick={() => session.applyRecordedReview(script, original)}>Use the original rules</button>}{" "}
                <button className="btn quiet small" onClick={openSettings}>Add a key</button>
              </p>
            </section>
          )}

          <section className="actions">
            <button className="btn" onClick={() => { session.keepRemaining(); go("promotion"); }} disabled={question}>
              {pending > 0 ? "These rules look right" : "Continue to the test"}
            </button>
            <span className="small muted">{locked ? "These rules are fixed, because the test has already started. Reset the demo to change them." : question ? "Answer Claude's question first." : pending > 0 ? "Next, we test Claude on them." : ""}</span>
          </section>

          <Inspect label="Inspect how Claude wrote these">
            <section>
              <p className="method">
                One call to {state.config.model} at {state.config.effort.draft} effort, with all {int(state.dataset.training)} training cases in the prompt.
                {live ? "" : " Replayed from the recording."} Each rule has to cite at least {MIN_CITED_CASES} of those cases. Open a rule's details to see
                its exact wording and the cases behind it.
              </p>
            </section>
            {(state.draft?.observations.length ?? 0) > 0 && (
              <section>
                <h2>What Claude noticed but left out</h2>
                <ul className="observations">
                  {state.draft?.observations.map((o) => <li key={o}>{o}</li>)}
                </ul>
              </section>
            )}
          </Inspect>
        </>
      )}
    </>
  );
}

const VERDICT_TAG: Record<ReviewedRule["verdict"], string | null> = { pending: null, kept: "Approved", edited: "Approved with your answer", struck: "Removed" };

function RuleRow({ reviewed, evidence, openEdit, locked }: { reviewed: ReviewedRule; evidence: RuleEvidence | undefined; openEdit: number; locked: boolean }) {
  const { session } = useDemo();
  const { rule, verdict, note } = reviewed;
  const plain = plainRule(rule);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [when, setWhen] = useState(rule.when);
  const [then, setThen] = useState(rule.then);
  const [why, setWhy] = useState(note ?? "");
  const [peek, setPeek] = useState<string | null>(null);
  const clean = evidence ? evidenceIsClean(evidence) : true;
  const startEdit = () => {
    // The question card may have changed the rule since this row was drawn.
    setWhen(rule.when);
    setThen(rule.then);
    setWhy(note ?? "");
    setEditing(true);
  };
  const row = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (!openEdit) return;
    setEditing(true);
    row.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [openEdit]);

  return (
    <li ref={row} className={`rule${verdict === "struck" ? " struck" : ""}`}>
      <div>
        <div className="body">
          <h3>{plain.title}</h3>
          <p className="says">{plain.text}</p>
        </div>
        {!clean && <p className="small" style={{ color: "var(--wait)" }}>Claude couldn't back this one up with enough past payments. Check it closely.</p>}
        {VERDICT_TAG[verdict] && <span className={`tag ${verdict === "struck" ? "undone" : "executed"}`}>{VERDICT_TAG[verdict]}</span>}
        {editing && !locked && (
          <div className="edit-form">
            <label className="small muted" htmlFor={`${rule.id}-when`}>When should this happen? This is Claude's exact wording.</label>
            <textarea id={`${rule.id}-when`} rows={2} value={when} onChange={(e) => setWhen(e.target.value)} />
            <label className="small muted" htmlFor={`${rule.id}-then`}>What should Claude do?</label>
            {isActionCode(rule.then) ? (
              <select id={`${rule.id}-then`} value={then} onChange={(e) => setThen(e.target.value)}>
                {ACTION_CODES.map((a) => <option key={a} value={a}>{ACTION_PLAIN[a]}</option>)}
              </select>
            ) : (
              <input id={`${rule.id}-then`} value={then} onChange={(e) => setThen(e.target.value)} />
            )}
            <label className="small muted" htmlFor={`${rule.id}-why`}>Your reason</label>
            <input id={`${rule.id}-why`} value={why} onChange={(e) => setWhy(e.target.value)} />
            <div className="actions">
              <button className="btn small" onClick={() => { session.review(rule.id, "edited", why, { when, then }); setEditing(false); }}>Save</button>
              <button className="btn quiet small" onClick={() => setEditing(false)}>Cancel</button>
              <button className="btn quiet small" onClick={() => { session.review(rule.id, "struck"); setEditing(false); }}>Remove this rule</button>
            </div>
          </div>
        )}
        {open && (
          <div className="rule-detail">
            <h4>{rule.id}. {rule.title}</h4>
            <dl>
              <dt>When</dt><dd>{rule.when}</dd>
              <dt>Then</dt><dd>{rule.then}</dd>
            </dl>
            <p className="why">{rule.rationale}</p>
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
        )}
      </div>
      <div className="actions" role="group" aria-label={plain.title}>
        <button className="btn quiet small" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Hide" : "Details"}</button>
        {locked ? null : verdict === "struck" ? (
          <button className="btn quiet small" onClick={() => session.review(rule.id, "pending")}>Put back</button>
        ) : (
          <button className="btn quiet small" onClick={startEdit} disabled={editing}>Change</button>
        )}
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
