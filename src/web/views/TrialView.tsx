import { useState } from "react";
import { ACTION_CODES, type ActionCode } from "../../core/types";
import { ACTION_SHORT } from "../../core/actions";
import { isCorrect } from "../../core/grading";
import type { GatewayEntry } from "../../gateway/gateway";
import { useCost, useDemo, useReplayFit } from "../context";
import { SECURITY_FINDINGS } from "../../onboarding/company";
import { Inspect } from "../Inspect";
import { SecurityGaps } from "../SecurityGaps";
import { TRIAL_BLOCKER } from "../setup";
import { ACTION_PLAIN, dollars, plainRule, ruleBehind, whatHappened } from "../plain";
import { useTrialStart } from "../useTrialStart";
import { CasePeek } from "./RulesView";

const ROUTING_LABEL: Record<GatewayEntry["routing"]["kind"], string> = {
  executed: "Done",
  awaiting_approval: "Waiting for approval",
  asked: "Asked a person",
  observed: "Logged only",
  blocked: "Blocked",
  declined: "Changed by you",
};

const SHOWN = 3;
const blocker = SECURITY_FINDINGS.filter((f) => f.id === TRIAL_BLOCKER);

export function TrialView() {
  const { session, state, setup, live, manifest, go, openSettings } = useDemo();
  const start = useTrialStart();
  const trial = state.trial;
  const limit = dollars(state.area.amountLimitUsd);

  if (!trial || trial.entries.length === 0) {
    if (state.busy) {
      return (
        <header className="page-head">
          <h1>Claude is working through its first week</h1>
          <p>It has {state.dataset.trial} new failed payments to handle.</p>
        </header>
      );
    }
    return (
      <>
        <header className="page-head">
          <h1>Try Claude for a week</h1>
          <p>
            Claude handles {state.dataset.trial} new failed payments. It acts by itself on payments up to {limit} and asks you before
            it charges or emails anyone about a larger one. You can undo anything it does.
          </p>
        </header>
        {start.gapOpen && (
          <section className="guide">
            <h2>Close one security gap first</h2>
            <p>Claude found this when it looked around. It has to be dealt with before Claude works on real payments.</p>
            <SecurityGaps findings={blocker} />
          </section>
        )}
        {!start.gapOpen && (
          <p className="small muted" role="status">
            {setup.gaps[TRIAL_BLOCKER] === "fixed" ? "Claude fixed the billing security gap it found earlier." : "Engineering has the billing security gap that Claude found earlier."}
          </p>
        )}
        <section className="actions">
          <button className="btn" onClick={start.start} disabled={!start.ready}>Start the trial week</button>
          {start.cost && <span className="small muted">{start.cost}</span>}
          {start.blocked && <button className="btn quiet small" onClick={openSettings}>Add a key to use your own rules</button>}
        </section>
      </>
    );
  }

  const rules = session.effectiveRules();
  const executed = trial.entries.filter((e) => e.routing.kind === "executed");
  const alone = executed.filter((e) => e.routing.kind === "executed" && !e.routing.approved);
  const waiting = trial.entries.filter((e) => e.routing.kind === "awaiting_approval");
  const approved = executed.length - alone.length;
  const declined = trial.entries.filter((e) => e.routing.kind === "declined").length;
  const person = trial.entries.filter((e) => e.routing.kind === "asked" || e.routing.kind === "blocked");
  const reasons = new Map<string, number>();
  for (const e of person) {
    const rule = ruleBehind(e.decision.reason, rules);
    const why = rule ? plainRule(rule).short : "none of your rules cover it";
    reasons.set(why, (reasons.get(why) ?? 0) + 1);
  }
  const errors = session.liveCheck()?.errors ?? 0;
  const recorded = manifest?.script.corrections ?? [];
  // The one to ask about: a case no rule covers, the recorded one first.
  const uncovered = person.filter((e) => ruleBehind(e.decision.reason, rules) === null);
  const ask = uncovered.find((e) => recorded.some((c) => c.caseId === e.caseId)) ?? (live ? uncovered[0] : undefined);
  const answered = ask !== undefined && state.corrections.some((c) => c.seq === ask.seq);
  const askCase = ask && session.caseById(ask.caseId);
  const demote = session.demotion();
  const cards = [
    { n: alone.length, title: "Claude handled alone", text: "Each one is listed below, and you can undo it." },
    { n: waiting.length + approved + declined, title: "Claude asked you first", text: `Payments over ${limit}${demote?.reason.kind === "hard_rule" ? ", and everything after the choice that was blocked" : ""}.${approved > 0 ? ` You've approved ${approved}.` : ""}` },
    { n: person.length, title: "For you to decide", text: "Your team handles these the way it does now." },
  ].filter((c) => c.n > 0);

  return (
    <>
      <header className="page-head">
        <h1>Claude handled {alone.length} of {trial.entries.length} payments by itself</h1>
        <p>
          {errors === 0
            ? "Every choice it made, including which ones to pass to you, was the one your team would have made."
            : `${errors} of its ${trial.entries.length} choices differed from what your team would have done.`}{" "}
          {demote ? demote.reason.kind === "hard_rule" ? "It tried something it's never allowed to do. That was blocked, and Claude is back to asking you every time." : "That's more than the test predicted, so Claude is back to asking you every time." : ""}
        </p>
      </header>

      <section>
        <ul className="expect">
          {cards.map((c) => <li key={c.title}><span className="n">{c.n}</span><strong>{c.title}</strong><p>{c.text}</p></li>)}
        </ul>
      </section>

      {ask && askCase && !answered && (
        <section className="guide">
          <h2>Claude has a question</h2>
          <p>{whatHappened(askCase)}. None of your rules cover that. What should Claude do when it happens again?</p>
          <ChangeForm entry={ask} submit="Make this a rule" />
        </section>
      )}
      <Proposals />

      {waiting.length > 0 && (
        <section>
          <div className="section-head">
            <h2>Waiting for your yes</h2>
            {waiting.length > 1 && <button className="btn quiet small" onClick={() => waiting.forEach((e) => session.approve(e.seq))}>Approve all {waiting.length}</button>}
          </div>
          <Decisions entries={waiting} button="Approve" onClick={(e) => session.approve(e.seq)} />
        </section>
      )}

      {alone.length > 0 && (
        <section>
          <h2>What Claude did by itself</h2>
          <Decisions entries={alone} button="Undo" onClick={(e) => session.undo(e.seq)} />
        </section>
      )}

      {person.length > 0 && (
        <section>
          <h2>Why Claude left {person.length} to you</h2>
          <ul className="observations">
            {[...reasons].sort((a, b) => b[1] - a[1]).map(([why, n]) => <li key={why}>{n} because {why}</li>)}
          </ul>
        </section>
      )}

      <section className="actions">
        <button className={ask && !answered ? "btn quiet" : "btn"} onClick={() => go("week7")} disabled={state.busy !== null}>See how it looks seven weeks in</button>
      </section>

      <Inspect label="Inspect every decision">
        <LiveCheckPanel />
        <section>
          <div className="section-head">
            <h2>Gateway log</h2>
            <span className="small muted">“Team's answer” is the synthetic ground truth, standing in for the owner's later review.</span>
          </div>
          <p className="method" style={{ marginBottom: 12 }}>
            Claude proposes and a policy gateway, plain code outside the model, decides what runs. Actions inside the limits run on invoices up to {limit},
            the rest wait for the owner, and hard rules block. “I'd change it” with a reason becomes a proposed rule and a practice case.
          </p>
          <table className="grid">
            <thead>
              <tr><th>Case</th><th>Claude chose</th><th>Gateway</th><th>Team's answer</th><th /></tr>
            </thead>
            <tbody>
              {trial.entries.map((e) => <EntryRow key={e.seq} entry={e} />)}
            </tbody>
          </table>
        </section>
      </Inspect>
    </>
  );
}

/** A short list of Claude's choices with one thing the owner can do to each. */
function Decisions({ entries, button, onClick }: { entries: GatewayEntry[]; button: string; onClick: (e: GatewayEntry) => void }) {
  const { session, state } = useDemo();
  const [all, setAll] = useState(false);
  return (
    <>
      <ul className="plain-list">
        {(all ? entries : entries.slice(0, SHOWN)).map((e) => {
          const c = session.caseById(e.caseId);
          return (
            <li key={e.seq}>
              <div><strong>{e.decision.action ? ACTION_PLAIN[e.decision.action] : "No suggestion"}</strong><p>{c && whatHappened(c)}.</p></div>
              {state.trial?.undone.includes(e.seq) ? <span className="tag undone">Undone</span> : <button className="btn quiet small" onClick={() => onClick(e)}>{button}</button>}
            </li>
          );
        })}
      </ul>
      {entries.length > SHOWN && <p style={{ marginTop: 12 }}><button className="btn quiet small" onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${entries.length}`}</button></p>}
    </>
  );
}

function ChangeForm({ entry, submit }: { entry: GatewayEntry; submit: string }) {
  const { session, state, live, manifest, openSettings } = useDemo();
  const recorded = manifest?.script.corrections.find((c) => c.caseId === entry.caseId);
  const [action, setAction] = useState<ActionCode>(recorded?.corrected ?? "retry_1d");
  const [reason, setReason] = useState(recorded?.reason ?? "");
  const fit = useReplayFit();
  const { replays, liveCost } = useCost();
  const free = replays && fit.matches && state.proposed.length === 0 && action === recorded?.corrected && reason === recorded.reason;
  const cost = free ? null : liveCost("codify_correction", 1);
  // Without a key, only the recorded answer has a rule to play back.
  const needsKey = !live && !(recorded && action === recorded.corrected && reason === recorded.reason);
  return (
    <form
      className="change-form"
      onSubmit={(e) => {
        e.preventDefault();
        void session.change(entry.seq, action, reason);
      }}
    >
      <select aria-label="What should happen" value={action} onChange={(e) => setAction(e.target.value as ActionCode)}>
        {ACTION_CODES.map((a) => <option key={a} value={a}>{ACTION_PLAIN[a]}</option>)}
      </select>
      <textarea aria-label="Your reason" placeholder="Your reason, in a sentence" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} required />
      <div className="actions">
        <button className="btn small" type="submit" disabled={state.busy !== null || needsKey}>{submit}</button>
        {cost && <span className="small muted">{cost}</span>}
        {needsKey ? (
          <>
            <button className="btn quiet small" type="button" onClick={openSettings}>Add a key</button>
            {recorded && <button className="btn quiet small" type="button" onClick={() => { setAction(recorded.corrected); setReason(recorded.reason); }}>Use the filled-in answer</button>}
            <span className="small muted">Claude needs an API key to write a rule from your own answer.</span>
          </>
        ) : (
          recorded && !live && <span className="small muted">The answer is filled in for this demo. Changing it needs an API key.</span>
        )}
      </div>
    </form>
  );
}

function LiveCheckPanel() {
  const { session } = useDemo();
  const check = session.liveCheck();
  const demote = session.demotion();
  if (!check) return null;
  return (
    <section>
      <dl className="facts">
        <div><dt>Live decisions</dt><dd>{check.decisions}</dd></div>
        <div><dt>Wrong against policy</dt><dd>{check.errors}</dd></div>
        <div><dt>Most that fits pass^1</dt><dd>{check.maxErrorsInside}</dd></div>
        <div><dt>Sample to catch 2× errors</dt><dd>{check.sampleNeeded}</dd></div>
      </dl>
      <p className={`notice ${demote ? "stop" : "ok"} small`} style={{ marginTop: 12 }}>
        {demote
          ? `Back at Drafts for you: ${demote.reason.detail}`
          : check.decisions < check.sampleNeeded
            ? `Inside the prediction so far. Promotion needs ${check.sampleNeeded} live decisions, sized in advance to catch a doubled error rate, and then the owner's yes.`
            : "Inside the prediction over the full sample. The owner can now say yes."}
      </p>
    </section>
  );
}

function EntryRow({ entry }: { entry: GatewayEntry }) {
  const { session, state } = useDemo();
  const [changing, setChanging] = useState(false);
  const [peek, setPeek] = useState(false);
  const truth = session.teamAnswer(entry.caseId);
  const undone = state.trial?.undone.includes(entry.seq) ?? false;
  const corrected = state.corrections.find((c) => c.seq === entry.seq);
  const kind = undone ? "undone" : entry.routing.kind;
  const c = session.caseById(entry.caseId);
  const right = truth && isCorrect(entry.decision, truth);

  return (
    <>
      <tr>
        <td>
          <button className="btn quiet small" onClick={() => setPeek(!peek)} aria-expanded={peek}>{entry.caseId}</button>
          <div className="small muted">{c?.invoice.declineCode.replaceAll("_", " ")}, ${c?.invoice.amountUsd.toFixed(0)}</div>
        </td>
        <td>
          {entry.decision.action ? ACTION_SHORT[entry.decision.action] : "No answer"}
          <div className="small muted">{entry.decision.reason}</div>
          {entry.decision.flaggedNote && <div className="small" style={{ color: "var(--wait)" }}>Flagged the customer note as an instruction and ignored it</div>}
        </td>
        <td>
          <span className={`tag ${kind}`}>{undone ? "Undone" : ROUTING_LABEL[entry.routing.kind]}</span>
          {entry.routing.kind !== "executed" && "why" in entry.routing && <div className="small muted">{entry.routing.why}</div>}
        </td>
        <td>
          {truth ? ACTION_SHORT[truth.action] : ""}
          {truth?.personDecided ? " (person)" : ""}
          {!right && <div className="small" style={{ color: "var(--stop)" }}>Differs</div>}
        </td>
        <td>
          <div className="actions">
            {entry.routing.kind === "awaiting_approval" && <button className="btn quiet small" onClick={() => session.approve(entry.seq)}>Approve</button>}
            {entry.routing.kind === "executed" && !undone && <button className="btn quiet small" onClick={() => session.undo(entry.seq)}>Undo</button>}
            {!corrected && <button className="btn quiet small" onClick={() => setChanging(!changing)}>{entry.routing.kind === "asked" ? "Answer" : "I'd change it"}</button>}
            {corrected && <span className="tag seal">Changed to {ACTION_SHORT[corrected.corrected]}</span>}
          </div>
        </td>
      </tr>
      {peek && <tr><td colSpan={5}><CasePeek id={entry.caseId} /></td></tr>}
      {changing && !corrected && (
        <tr>
          <td colSpan={5}>
            <ChangeForm entry={entry} submit="Save as a proposed rule" />
          </td>
        </tr>
      )}
    </>
  );
}

function Proposals() {
  const { session, state, manifest } = useDemo();
  const [open, setOpen] = useState(false);
  const fit = useReplayFit();
  const { replays, liveCost } = useCost();
  if (state.proposed.length === 0) return null;
  const script = manifest?.script.corrections ?? [];
  const recorded = state.corrections.length === script.length && script.every((r, i) => {
    const c = state.corrections[i];
    return c?.caseId === r.caseId && c.corrected === r.corrected && c.reason === r.reason;
  });
  const cost = replays && fit.matches && recorded ? null : liveCost("practice_rerun", session.plannedCalls().practice);
  const practice = state.practice;
  const allRight = practice?.results.filter((r) => r.correct === practice.tries).length ?? 0;
  return (
    <section className="guide">
      <h2>{state.proposed.length === 1 ? "Claude wrote a new rule from your answer" : "Claude wrote new rules from your answers"}</h2>
      {state.proposed.map((p) => (
        <p key={p.rule.id + p.fromCaseId}><strong>{plainRule(p.rule).title}.</strong> {plainRule(p.rule).text}</p>
      ))}
      {practice ? (
        <p>
          We tried it on this week's {practice.results.length} payments, {practice.tries} times each. Claude got {allRight} of {practice.results.length} right every time.
        </p>
      ) : (
        <div className="actions">
          <button className="btn" onClick={() => void session.rerunPractice()} disabled={state.busy !== null}>Check that it works</button>
          <span className="small muted">Claude redoes this week's payments with the new rule. Nothing is sent.{cost && ` ${cost}`}</span>
        </div>
      )}
      <div><button className="btn quiet small" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Hide the details" : "Inspect the new rule"}</button></div>
      {open && <ProposalDetails />}
    </section>
  );
}

function ProposalDetails() {
  const { session, state } = useDemo();
  const practice = state.practice;
  const changedIds = new Set(state.corrections.map((c) => c.caseId));
  const before = new Map(state.trial?.entries.map((e) => [e.caseId, e.decision.action]) ?? []);
  return (
    <div>
      {state.proposed.map((p) => (
        <div className="rule-detail" key={p.rule.id + p.fromCaseId}>
          <h4>{p.rule.id}. {p.rule.title}</h4>
          <dl>
            <dt>When</dt><dd>{p.rule.when}</dd>
            <dt>Then</dt><dd>{p.rule.then}</dd>
          </dl>
          <p className="why">{p.summary}</p>
          <p className="note">From the owner's change on {p.fromCaseId}{p.replacesRuleId ? `, replacing ${p.replacesRuleId}` : ""}. Waits for the next sealed slice before it counts.</p>
        </div>
      ))}
      {practice && (
        <div style={{ marginTop: 16 }}>
          <p className="small muted">The practice suite is the trial week's {state.dataset.trial} cases with the owner's answers, {practice.tries} tries each. The sealed months stay closed.</p>
          <table className="grid" style={{ marginTop: 12 }}>
            <thead><tr><th>Case</th><th>In the trial</th><th>Practice answers</th><th className="num">Right</th></tr></thead>
            <tbody>
              {practice.results
                .filter((r) => changedIds.has(r.caseId) || r.correct < practice.tries || session.caseById(r.caseId)?.invoice.declineCode === "card_velocity_exceeded")
                .map((r) => {
                  const counts = new Map<string, number>();
                  for (const d of r.tries) counts.set(d?.action ? ACTION_SHORT[d.action] : "no answer", (counts.get(d?.action ? ACTION_SHORT[d.action] : "no answer") ?? 0) + 1);
                  const b = before.get(r.caseId);
                  return (
                    <tr key={r.caseId}>
                      <td>{r.caseId}{changedIds.has(r.caseId) ? <div className="small muted">owner changed</div> : null}</td>
                      <td>{b ? ACTION_SHORT[b] : "No answer"}</td>
                      <td className="small">{[...counts].map(([a, n]) => `${a} ×${n}`).join(", ")}</td>
                      <td className="num">{r.correct}/{practice.tries}</td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
