import { useEffect } from "react";
import { auditEvents, CONNECTORS, connectorName, SECURITY_FINDINGS, STAGES, WORK_AREAS, type AuditEvent, type ConnectorId } from "../../onboarding/company";
import { useDemo } from "../context";
import { auditDone, connectedSet } from "../setup";
import { int } from "../format";
import { Inspect } from "../Inspect";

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

  // Opening this step is the go-ahead, so it starts by itself.
  useEffect(() => {
    if (step === null) dispatch({ type: "audit_start" });
  }, [step, dispatch]);

  const played = events.slice(0, step ?? 0);
  const current = events[Math.min(step ?? 0, events.length - 1)];
  const read = new Set(played.flatMap((e) => (e.stage === "inventory" && e.source ? [e.source] : [])));
  const records = CONNECTORS.filter((c) => read.has(c.id)).reduce((s, c) => s + c.records, 0);
  const traced = played.filter((e) => e.stage === "link").length;
  const found = played.filter((e) => e.stage === "security" && e.source).length;
  const gaps = SECURITY_FINDINGS.filter((f) => connected.has(f.source)).map((f) => setup.gaps[f.id]);
  const handled = gaps.filter(Boolean).length;
  const unread = WORK_AREAS.filter((a) => a.needs.some((n) => !connected.has(n)));

  const steps = (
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
  );

  return (
    <>
      <header className="page-head">
        <h1>{done ? "Claude has finished looking around" : "Claude is looking around"}</h1>
        <p>
          {done
            ? "Next, see where your teams' time goes and what Claude could help with."
            : `Claude goes through your ${connected.size} connected tools to see how work gets done, and checks for security gaps on the way. It would take about a week in real life. This demo takes ${Math.round((events.length * STEP_MS) / 1000)} seconds.`}
        </p>
      </header>

      {done && (
        <section>
          <ul className="expect">
            <li><span className="n">{traced}</span><strong>Kinds of work Claude followed</strong><p>From start to finish, across your tools.</p></li>
            <li><span className="n">{found}</span><strong>Security gaps found</strong><p>{handled === 0 ? "The urgent ones are on the next page." : handled === found ? "Each one is fixed or with someone." : `You've acted on ${handled} of them.`}</p></li>
            <li><span className="n">0</span><strong>Changes made</strong><p>{gaps.some((g) => g === "fixed" || g === "fixing") ? "Claude only looked. It started on fixes when you asked." : "Claude only looked."}</p></li>
          </ul>
        </section>
      )}

      {done && (
        <section className="actions">
          <button className="btn" onClick={() => go("company")}>See what Claude found</button>
          {unread.length > 0 && <button className="btn quiet" onClick={() => go("connect")}>Connect more tools</button>}
        </section>
      )}

      {!done && steps}

      {done && (
        <Inspect label="Inspect everything Claude did">
          {steps}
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
