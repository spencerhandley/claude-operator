import { useState } from "react";
import { ACTION_CODES, type ActionCode } from "../../core/types";
import { ACTION_LABELS, ACTION_SHORT } from "../../core/actions";
import { STEP_LABELS } from "../../core/ladder";
import type { GatewayEntry } from "../../gateway/gateway";
import { useDemo, useReplayFit } from "../context";
import { CasePeek } from "./RulesView";

const ROUTING_LABEL: Record<GatewayEntry["routing"]["kind"], string> = {
  executed: "Done",
  awaiting_approval: "Waiting for approval",
  asked: "Asked a person",
  observed: "Logged only",
  blocked: "Blocked",
};

export function TrialView() {
  const { session, state, go, openSettings } = useDemo();
  const fit = useReplayFit();
  const outcome = session.promotionOutcome();
  const trial = state.trial;

  if (!outcome || outcome.kind !== "earns_trial") {
    return (
      <>
        <header className="page-head"><h1>Trial week</h1></header>
        <p className="notice">The area has not earned a trial yet. <button className="btn quiet small" onClick={() => go("promotion")}>Go to the promotion test</button></p>
      </>
    );
  }

  return (
    <>
      <header className="page-head">
        <h1>Trial week at “{STEP_LABELS[outcome.to]}”</h1>
        <p>
          New cases arrive. Claude decides each one and a policy gateway, plain code outside the model, decides what runs: actions inside the limits
          run on invoices under ${state.area.amountLimitUsd}, the rest wait for the owner, and hard rules block. When you disagree, “I'd
          change it” with a reason becomes a proposed rule and a practice case.
        </p>
      </header>

      {!trial && (
        <section className="actions">
          <button className="btn" onClick={() => void session.startTrial()} disabled={state.busy !== null || fit.blocked}>Run the trial week</button>
          <span className="small muted">{state.dataset.trial} cases, one try each, {session.plannedCalls().trial} calls.</span>
          {fit.blocked && <button className="btn quiet small" onClick={openSettings}>Add a key to run your rule set</button>}
        </section>
      )}

      {trial && trial.entries.length > 0 && (
        <>
          <LiveCheckPanel />
          <section>
            <div className="section-head">
              <h2>Gateway log</h2>
              <span className="small muted">“Team's answer” is the synthetic ground truth, standing in for the owner's later review.</span>
            </div>
            <table className="grid">
              <thead>
                <tr><th>Case</th><th>Claude chose</th><th>Gateway</th><th>Team's answer</th><th /></tr>
              </thead>
              <tbody>
                {trial.entries.map((e) => <EntryRow key={e.seq} entry={e} />)}
              </tbody>
            </table>
          </section>
          <Proposals />
          <section className="actions">
            <button className="btn quiet" onClick={() => go("week7")} disabled={state.busy !== null}>Skip ahead to week 7</button>
            <span className="small muted">Simulated. It picks up from the results above.</span>
          </section>
        </>
      )}
    </>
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
          ? `Steps back to Drafts for you: ${demote.reason.detail}`
          : check.decisions < check.sampleNeeded
            ? `Inside the prediction so far. Promotion needs ${check.sampleNeeded} live decisions, sized in advance to catch a doubled error rate, and then the owner's yes.`
            : "Inside the prediction over the full sample. The owner can now say yes."}
      </p>
    </section>
  );
}

function EntryRow({ entry }: { entry: GatewayEntry }) {
  const { session, state, manifest } = useDemo();
  const [changing, setChanging] = useState(false);
  const [peek, setPeek] = useState(false);
  const recorded = manifest?.script.corrections.find((c) => c.caseId === entry.caseId);
  const [action, setAction] = useState<ActionCode>(recorded?.corrected ?? "retry_1d");
  const [reason, setReason] = useState(recorded?.reason ?? "");
  const truth = session.teamAnswer(entry.caseId);
  const undone = state.trial?.undone.includes(entry.seq) ?? false;
  const corrected = state.corrections.find((c) => c.seq === entry.seq);
  const kind = undone ? "undone" : entry.routing.kind;
  const c = session.caseById(entry.caseId);
  const right = truth && entry.decision.action !== null && (entry.decision.action === truth.action || (entry.decision.action === "escalate" && truth.personDecided));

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
            <form
              className="change-form"
              onSubmit={(e) => {
                e.preventDefault();
                setChanging(false);
                void session.change(entry.seq, action, reason);
              }}
            >
              <select aria-label="What should happen" value={action} onChange={(e) => setAction(e.target.value as ActionCode)}>
                {ACTION_CODES.map((a) => <option key={a} value={a}>{ACTION_LABELS[a]}</option>)}
              </select>
              <input aria-label="Your reason" placeholder="Your reason, in a sentence" value={reason} onChange={(e) => setReason(e.target.value)} required />
              <button className="btn small" type="submit" disabled={state.busy !== null}>Save as a proposed rule</button>
            </form>
            {recorded && <p className="small muted" style={{ marginTop: 4 }}>Filled in from the recorded run. Changing the words needs a key.</p>}
          </td>
        </tr>
      )}
    </>
  );
}

function Proposals() {
  const { session, state } = useDemo();
  if (state.proposed.length === 0) return null;
  const practice = state.practice;
  const changedIds = new Set(state.corrections.map((c) => c.caseId));
  const before = new Map(state.trial?.entries.map((e) => [e.caseId, e.decision.action]) ?? []);
  const allRight = practice?.results.filter((r) => r.correct === practice.tries).length ?? 0;
  return (
    <section>
      <div className="section-head"><h2>Proposed rules</h2></div>
      <ol className="rules">
        {state.proposed.map((p) => (
          <li className="rule" key={p.rule.id + p.fromCaseId}>
            <span className="id">{p.rule.id}</span>
            <div>
              <h3>{p.rule.title}</h3>
              <dl>
                <dt>When</dt><dd>{p.rule.when}</dd>
                <dt>Then</dt><dd>{p.rule.then}</dd>
              </dl>
              <p className="why">{p.summary}</p>
              <p className="note">From the owner's change on {p.fromCaseId}{p.replacesRuleId ? `, replacing ${p.replacesRuleId}` : ""}. Waits for the next sealed slice before it counts.</p>
            </div>
            <span />
          </li>
        ))}
      </ol>
      <div className="actions" style={{ marginTop: 16 }}>
        <button className="btn" onClick={() => void session.rerunPractice()} disabled={state.busy !== null}>Rerun the practice suite</button>
        <span className="small muted">The trial week's {state.dataset.trial} cases with the owner's answers, 8 tries each. The sealed months stay closed.</span>
      </div>
      {practice && (
        <div style={{ marginTop: 16 }}>
          <p className="notice ok small">{allRight} of {practice.results.length} practice cases right on all {practice.tries} tries with the proposed rule in place.</p>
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
    </section>
  );
}
