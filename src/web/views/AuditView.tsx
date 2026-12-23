import { useEffect, useRef } from "react";
import { auditEvents, CONNECTORS, connectorName, SECURITY_FINDINGS, STAGES, WORK_AREAS, type AuditEvent, type ConnectorId } from "../../onboarding/company";
import { useDemo } from "../context";
import { auditDone, canAudit, connectedSet } from "../setup";
import { int } from "../format";
import { Gate } from "./Gate";

const STEP_MS = 480;

export function AuditView() {
  const { setup, dispatch, go } = useDemo();
  const connected = connectedSet(setup);
  const events = auditEvents(connected);
  const step = setup.auditStep;
  const running = step !== null && step < events.length;
  const done = auditDone(setup);
  const log = useRef<HTMLOListElement>(null);

  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => dispatch({ type: "audit_tick" }), STEP_MS);
    return () => clearInterval(t);
  }, [running, dispatch]);

  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [step]);

  if (!canAudit(setup)) {
    const need = CONNECTORS.filter((c) => c.required && !connected.has(c.id)).map((c) => c.name);
    return <Gate title="Company audit" need={`The audit still needs ${need.join(" and ")}.`} to="connect" action="Connect services" />;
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
        <h1>{done ? "The audit is finished" : "Audit the whole company"}</h1>
        <p>
          Claude reads the {connected.size} connected services, checks what an outsider could reach, and follows each kind of work from one system
          to the next. A real audit would take about a week. This playback takes about {Math.round((events.length * STEP_MS) / 1000)} seconds.
        </p>
      </header>

      {step === null && (
        <section className="actions">
          <button className="btn" onClick={() => dispatch({ type: "audit_start" })}>Start the audit</button>
          <span className="small muted">Read-only. It changes nothing in any system.</span>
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
          </section>
          <section>
            <Trace connected={connected} played={played} current={running ? current : undefined} />
          </section>
          <section>
            <dl className="facts">
              <div><dt>Records read</dt><dd>{int(records)}</dd></div>
              <div><dt>Kinds of work traced</dt><dd>{traced}</dd></div>
              <div><dt>Security findings</dt><dd>{found}</dd></div>
              <div><dt>Changes made</dt><dd>0</dd></div>
            </dl>
          </section>
          <section>
            <div className="section-head">
              <h2>What Claude did</h2>
              {running && <button className="btn quiet small" onClick={() => dispatch({ type: "audit_finish" })}>Show the finished audit</button>}
            </div>
            <ol className="audit-log" ref={log} tabIndex={0} aria-label="Audit log">
              {played.map((e, i) => (
                <li key={i}><span className="muted">{STAGES.find((s) => s.id === e.stage)?.name}</span><span>{e.text}</span></li>
              ))}
            </ol>
          </section>
        </>
      )}

      {done && (
        <>
          {unread.length > 0 && (
            <section>
              <p className="notice small">
                Not covered: {unread.map((a) => a.name.toLowerCase()).join(", ")}. Connect {[...new Set(unread.flatMap((a) => a.needs))].filter((n) => !connected.has(n)).map(connectorName).join(", ")} to include
                them. <button className="btn quiet small" onClick={() => go("connect")}>Add a service</button>
              </p>
            </section>
          )}
          <section className="actions">
            <button className="btn" onClick={() => go("company")}>See Fernhill's week</button>
            <span className="small muted">{SECURITY_FINDINGS.filter((f) => connected.has(f.source)).length} security findings are on the same page.</span>
          </section>
        </>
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
