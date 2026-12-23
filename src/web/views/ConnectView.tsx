import { useState } from "react";
import { CONNECTORS, KEPT_OUT, type Connector } from "../../onboarding/company";
import { useDemo } from "../context";
import { canAudit } from "../setup";
import { int } from "../format";

const CONNECT_MS = 900;

export function ConnectView() {
  const { setup, dispatch, go } = useDemo();
  const [open, setOpen] = useState<Connector["id"] | null>(null);
  const next = CONNECTORS.find((c) => !setup.connected.includes(c.id));
  const ready = canAudit(setup);
  const requiredLeft = CONNECTORS.filter((c) => c.required && !setup.connected.includes(c.id)).length;

  const allow = (c: Connector) => {
    dispatch({ type: "connecting", id: c.id });
    setOpen(null);
    setTimeout(() => dispatch({ type: "connected", id: c.id }), CONNECT_MS);
  };

  return (
    <>
      <header className="page-head">
        <h1>Connect the services Fernhill already uses</h1>
        <p>
          Claude reads them to learn how the company works, then suggests one area to take on first. Access is read-only until the leadership team
          signs a plan.
        </p>
      </header>

      <section className="guide" aria-live="polite">
        {next ? (
          <>
            <h2>{setup.connected.length === 0 ? `Start with ${next.name}` : `Next, ${next.name}`}</h2>
            <p>{next.ask}</p>
            <div className="actions">
              <button className="btn" onClick={() => setOpen(next.id)} disabled={setup.connecting !== null || open === next.id}>
                Connect {next.name}
              </button>
              {ready && <button className="btn quiet" onClick={() => go("audit")} disabled={setup.connecting !== null}>Go to the audit with {setup.connected.length} connected</button>}
              <button className="btn quiet" onClick={() => { setOpen(null); dispatch({ type: "connect_all" }); }}>Connect all {CONNECTORS.length}</button>
            </div>
            <p className="small muted">
              {ready
                ? "You can start the audit now. Each service you add lets it cover more of the company."
                : `The audit needs ${requiredLeft} more ${requiredLeft === 1 ? "service" : "services"} before it can start.`}
            </p>
          </>
        ) : (
          <>
            <h2>All {CONNECTORS.length} services are connected</h2>
            <p>Claude can now follow a piece of work from one system to the next.</p>
            <div className="actions"><button className="btn" onClick={() => go("audit")}>Go to the audit</button></div>
          </>
        )}
      </section>

      <section>
        <ul className="connectors">
          {CONNECTORS.map((c) => {
            const on = setup.connected.includes(c.id);
            const pending = setup.connecting === c.id;
            return (
              <li key={c.id} className={on ? "on" : undefined}>
                <div className="connector-row">
                  <span className="tile" aria-hidden="true">{c.name.charAt(0)}</span>
                  <div>
                    <h3>{c.name}</h3>
                    <span className="small muted">{c.kind}{c.required && !on ? ", needed for the audit" : ""}</span>
                  </div>
                  <span className="small">{on ? c.found : pending ? "Connecting…" : ""}</span>
                  {on ? (
                    <button className="btn quiet small" onClick={() => dispatch({ type: "disconnect", id: c.id })} disabled={setup.connecting !== null} aria-label={`Disconnect ${c.name}`}>Disconnect</button>
                  ) : (
                    <button className="btn quiet small" onClick={() => setOpen(open === c.id ? null : c.id)} disabled={setup.connecting !== null} aria-expanded={open === c.id} aria-label={`Connect ${c.name}`}>Connect</button>
                  )}
                </div>
                {open === c.id && (
                  <div className="consent">
                    <dl>
                      <dt>Claude will read</dt><dd>{c.reads}</dd>
                      <dt>It won't read</dt><dd>{c.leavesAlone}</dd>
                      <dt>Access</dt><dd>Read-only. An admin can remove it at any time.</dd>
                    </dl>
                    <div className="actions">
                      <button className="btn small" onClick={() => allow(c)}>Allow read-only access</button>
                      <button className="btn quiet small" onClick={() => setOpen(null)}>Cancel</button>
                      <span className="small muted">No sign-in opens. This is a stand-in.</span>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <section>
        <div className="section-head"><h2>Kept out unless an owner opts in</h2></div>
        <p>{KEPT_OUT.map((k, i) => (i === 0 || k.startsWith("HR") ? k : k.charAt(0).toLowerCase() + k.slice(1))).join(", ")}. Everyone at Fernhill can see what was read about their own work, and correct it.</p>
      </section>

      <section>
        <p className="small muted">
          Here for the working prototype? <button className="btn quiet small" onClick={() => go("history")}>Skip to step 6</button>
        </p>
      </section>
      <span className="sr-only" role="status">{int(setup.connected.length)} connected</span>
    </>
  );
}
