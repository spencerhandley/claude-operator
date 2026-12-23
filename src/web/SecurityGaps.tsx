import { connectorName, type FindingId, type SecurityFinding } from "../onboarding/company";
import { useDemo } from "./context";
import type { GapStatus } from "./setup";

const GAP_LABELS: Record<GapStatus, string> = {
  sent: "With engineering",
  fixing: "Fixing",
  fixed: "Fixed",
};

/** How long the made-up fix takes for each gap. */
const FIX_MS = 1300;

/** The two ways to close a gap. The fixes play out one after another. */
function useGapActions() {
  const { dispatch } = useDemo();
  return {
    fix(ids: readonly FindingId[]) {
      dispatch({ type: "fix_gaps", ids });
      ids.forEach((id, i) => setTimeout(() => dispatch({ type: "gap_fixed", id }), FIX_MS * (i + 1)));
    },
    send: (ids: readonly FindingId[]) => dispatch({ type: "send_gaps", ids }),
  };
}

/** One gap's status, or the two choices while it is still open. For the full table. */
export function GapChoice({ finding }: { finding: SecurityFinding }) {
  const { setup } = useDemo();
  const { fix, send } = useGapActions();
  const now = setup.gaps[finding.id];
  if (now) return <span className={`tag ${now}`} role="status">{GAP_LABELS[now]}</span>;
  return (
    <div className="gap-choice" role="group" aria-label={finding.title}>
      {setup.connected.includes(finding.fixIn) ? (
        <button className="btn small" onClick={() => fix([finding.id])}>Fix it now</button>
      ) : (
        <span className="small muted">Connect {connectorName(finding.fixIn)} to let Claude fix it</span>
      )}
      <button className="btn quiet small" onClick={() => send([finding.id])}>Send to engineering</button>
    </div>
  );
}

/**
 * Security gaps with the owner's two choices: Claude fixes them, or
 * engineering does. The tools were connected for reading only, so the fix
 * button is also where the owner allows the change, and the page says so.
 */
export function SecurityGaps({ findings }: { findings: readonly SecurityFinding[] }) {
  const { setup, go } = useDemo();
  const { fix, send } = useGapActions();
  const status = (f: SecurityFinding): GapStatus | undefined => setup.gaps[f.id];
  const open = findings.filter((f) => !status(f)).map((f) => f.id);
  const one = open.length === 1;
  const canFix = findings.every((f) => setup.connected.includes(f.fixIn));

  return (
    <>
      <ul className="plain-list" aria-live="polite">
        {findings.map((f) => {
          const now = status(f);
          return (
            <li key={f.id}>
              <div><strong>{f.title}</strong><p>{now === "fixed" ? f.fixed : f.detail}</p></div>
              {now && <span className={`tag ${now}`}>{GAP_LABELS[now]}</span>}
            </li>
          );
        })}
      </ul>
      {open.length > 0 && (
        <>
          <div className="actions" style={{ marginTop: 14 }}>
            {canFix && <button className="btn" onClick={() => fix(open)}>Fix {one ? "it" : "them"} now</button>}
            <button className={canFix ? "btn quiet" : "btn"} onClick={() => send(open)}>Send to engineering</button>
          </div>
          <p className="small muted" style={{ marginTop: 10 }}>
            {canFix ? (
              <>If you choose “Fix {one ? "it" : "them"} now”, you let Claude change {one ? "this one thing" : `these ${open.length} things`} and nothing else. Engineering gets a note of what changed.</>
            ) : (
              <>Claude can fix {one ? "this" : "these"} for you if you <button className="link" onClick={() => go("connect")}>connect GitHub</button>.</>
            )}
          </p>
        </>
      )}
    </>
  );
}
