import { useEffect } from "react";
import { auditEvents, CONNECTORS, connectorName, STAGES, WORK_AREAS, type AuditEvent, type ConnectorId } from "../../onboarding/company";
import { useDemo } from "../context";
import { auditDone, canAudit, connectedSet } from "../setup";
import { int } from "../format";
import { Inspect } from "../Inspect";
import { Gate } from "./Gate";

const STEP_MS = 480;

export function AuditView() {
  const { setup, dispatch, go } = useDemo();
  const connected = connectedSet(setup);
  const events = auditEvents(connected);
  const step = setup.auditStep;
  const running = step !== null && step < events.length;
  const done = auditDone(setup);

  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => dispatch({ type: "audit_tick" }), STEP_MS);
    return () => clearInterval(t);
  }, [running, dispatch]);

  if (!canAudit(setup)) {
    const need = CONNECTORS.filter((c) => c.required && !connected.has(c.id)).map((c) => c.name);
    return <Gate title="Let Claude look around" need={`Claude needs ${need.join(" and ")} to get started.`} to="connect" action="Connect your tools" />;
  }

  const played = events.slice(0, step ?? 0);
  const current = events[Math.min(step ?? 0, events.length - 1)];
  const read = new Set(played.flatMap((e) => (e.stage === "inventory" && e.source ? [e.source] : [])));
  const records = CONNECTORS.filter((c) => read.has(c.id)).reduce((s, c) => s + c.records, 0);
  const traced = played.filter((e) => e.stage === "link").length;
  const found = played.filter((e) => e.stage === "security" && e.source).length;
  const unread = WORK_AREAS.filter((a) => a.needs.some((n) => !connected.has(n)));

  return (
    <>
      <header className="page-head">
        <h1>{done ? "Claude has finished looking around" : running ? "Claude is looking around" : "Let Claude look around your company"}</h1>
        <p>
          {done
            ? "Here's what it found. Nothing in your tools was changed."
            : `Claude goes through your ${connected.size} connected tools to see how work gets done, and checks for security gaps on the way. It would take about a week in real life. This demo takes ${Math.round((events.length * STEP_MS) / 1000)} seconds.`}
        </p>
      </header>

      {step === null && (
        <section className="actions">
          <button className="btn" onClick={() => dispatch({ type: "audit_start" })}>Start</button>
          <span className="small muted">Claude only looks. It won't change anything.</span>
        </section>
      )}

      {done && (
        <section>
          <ul className="expect">
            <li><span className="n">{traced}</span><strong>Kinds of work Claude followed</strong><p>From start to finish, across your tools.</p></li>
            <li><span className="n">{found}</span><strong>Security gaps to fix</strong><p>You'll see the urgent ones next.</p></li>
            <li><span className="n">0</span><strong>Changes made</strong><p>Claude only looked.</p></li>
          </ul>
        </section>
      )}

      {done && (
        <section className="actions">
          <button className="btn" onClick={() => go("company")}>See what Claude found</button>
          {unread.length > 0 && <button className="btn quiet" onClick={() => go("connect")}>Connect more tools</button>}
        </section>
      )}

      {step !== null && (
        <>
          <section>
            <ol className="stages">
              {STAGES.map((s) => {
                const of = events.filter((e) => e.stage === s.id).length;
                const at = played.filter((e) => e.stage === s.id).length;
                const status = at === of ? "Done" : current?.stage === s.id ? "Working" : "Waiting";
                return <li key={s.id} className={status.toLowerCase()}><strong>{s.name}</strong><span>{status}</span></li>;
              })}
            </ol>
            {running && (
              <div className="now">
                <p className="small muted">{current?.text}</p>
                <button className="btn quiet small" onClick={() => dispatch({ type: "audit_finish" })}>Skip to the end</button>
              </div>
            )}
          </section>
          <section>
            <div className="trace-head small muted"><span>Your tools</span><span>Work Claude followed</span></div>
            <Trace connected={connected} played={played} current={running ? current : undefined} />
          </section>
        </>
      )}

      {done && (
        <Inspect label="Inspect everything Claude did">
          <section>
            <p className="small muted" style={{ marginBottom: 10 }}>
              Claude read {int(records)} records.
              {unread.length > 0 && ` It couldn't follow ${unread.map((a) => a.name.toLowerCase()).join(", ")} without ${[...new Set(unread.flatMap((a) => a.needs))].filter((n) => !connected.has(n)).map(connectorName).join(", ")}.`}
            </p>
            <ol className="audit-log" tabIndex={0} aria-label="Everything Claude did">
              {played.map((e, i) => (
                <li key={i}><span className="muted">{STAGES.find((s) => s.id === e.stage)?.name}</span><span>{e.text}</span></li>
              ))}
            </ol>
          </section>
        </Inspect>
      )}
    </>
  );
}

/** Services on the left, kinds of work on the right. A line means Claude used that service to trace that work. */
function Trace({ connected, played, current }: { connected: ReadonlySet<ConnectorId>; played: AuditEvent[]; current: AuditEvent | undefined }) {
  const row = 34;
  const h = CONNECTORS.length * row + 8;
  const w = 760;
  const lx = 190;
  const rx = 530;
  const y = (i: number) => 8 + i * row + row / 2;
  const readIds = new Set(played.flatMap((e) => (e.source ? [e.source] : [])));
  const tracedIds = new Set(played.flatMap((e) => (e.area ? [e.area] : [])));
  return (
    <svg className="chart trace" viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`${readIds.size} services read and ${tracedIds.size} kinds of work traced so far`}>
      {WORK_AREAS.flatMap((a, ai) =>
        a.needs.map((n) => {
          const si = CONNECTORS.findIndex((c) => c.id === n);
          const on = tracedIds.has(a.id);
          if (!on) return null;
          const mid = (lx + rx) / 2;
          return <path key={`${a.id}-${n}`} className="edge" pathLength={1} d={`M${lx},${y(si)} C${mid},${y(si)} ${mid},${y(ai)} ${rx},${y(ai)}`} />;
        }),
      )}
      {CONNECTORS.map((c, i) => {
        const on = readIds.has(c.id);
        const now = current?.source === c.id;
        return (
          <g key={c.id}>
            <circle cx={lx} cy={y(i)} r={now ? 7 : 5} className={on || now ? "node on" : "node"} />
            <text x={lx - 14} y={y(i) + 4} textAnchor="end" className={on || now ? "lit" : undefined}>{c.name}{connected.has(c.id) ? "" : " (not connected)"}</text>
          </g>
        );
      })}
      {WORK_AREAS.map((a, i) => {
        const on = tracedIds.has(a.id);
        return (
          <g key={a.id}>
            <circle cx={rx} cy={y(i)} r={5} className={on ? "node on" : "node"} />
            {on && <text x={rx + 14} y={y(i) + 4} className="lit">{a.name}</text>}
          </g>
        );
      })}
    </svg>
  );
}
