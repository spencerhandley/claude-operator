import { useRef, useState } from "react";
import { CONNECTORS, KEPT_OUT, type Connector } from "../../onboarding/company";
import { useDemo } from "../context";
import { canAudit } from "../setup";
import { int } from "../format";
import { listOf } from "../plain";

const CONNECT_MS = 900;

export function ConnectView() {
  const { setup, dispatch, go } = useDemo();
  const [chosen, setChosen] = useState<Connector["id"] | null>(null);
  const card = useRef<HTMLElement>(null);
  const left = CONNECTORS.filter((c) => !setup.connected.includes(c.id));
  const next = left.find((c) => c.id === chosen) ?? left[0];
  const ready = canAudit(setup);
  const needed = left.filter((c) => c.required && c.id !== next?.id).map((c) => c.name);
  const busy = setup.connecting !== null;

  const allow = (c: Connector) => {
    dispatch({ type: "connecting", id: c.id });
    setTimeout(() => dispatch({ type: "connected", id: c.id }), CONNECT_MS);
  };
  const choose = (c: Connector) => {
    setChosen(c.id);
    card.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  };

  return (
    <>
      <header className="page-head">
        <h1>Connect the tools you already use</h1>
        <p>
          Claude looks through them to learn how your company works, then suggests one job to start with. It can look but can't change
          anything unless you allow it later, and you can disconnect at any time.
        </p>
      </header>

      <section className="guide" aria-live="polite" ref={card}>
        {next ? (
          <>
            <h2>{setup.connected.length === 0 ? `Start with ${next.name}` : `Next, ${next.name}`}</h2>
            <p>{next.ask}</p>
            <dl className="access">
              <dt>Claude will see</dt><dd>{next.reads}</dd>
              <dt>It won't see</dt><dd>{next.leavesAlone}</dd>
            </dl>
            <div className="actions">
              <button className="btn" onClick={() => allow(next)} disabled={busy}>{setup.connecting === next.id ? "Connecting…" : `Connect ${next.name}`}</button>
              {ready && <button className="btn quiet" onClick={() => go("audit")} disabled={busy}>Continue with these {setup.connected.length}</button>}
              <button className="btn quiet" onClick={() => dispatch({ type: "connect_all" })}>Connect {setup.connected.length === 0 ? `all ${CONNECTORS.length}` : "the rest"}</button>
            </div>
            <p className="small muted">
              {ready
                ? "You have enough to continue. Each tool you add lets Claude see more of the company."
                : needed.length > 0
                  ? `Claude also needs ${listOf(needed)}. Everything else is optional.`
                  : "This is the last one Claude needs. Everything else is optional."}
            </p>
          </>
        ) : (
          <>
            <h2>You're all connected</h2>
            <p>Claude can now see how work moves through your company.</p>
            <div className="actions"><button className="btn" onClick={() => go("audit")}>Continue</button></div>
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
                    <span className="small muted">{c.kind}{on ? "" : c.required ? ", needed to start" : ", optional"}</span>
                  </div>
                  <span className="small">{on ? c.found : pending ? "Connecting…" : ""}</span>
                  {on ? (
                    <button className="btn quiet small" onClick={() => dispatch({ type: "disconnect", id: c.id })} disabled={busy} aria-label={`Disconnect ${c.name}`}>Disconnect</button>
                  ) : (
                    c.id === next?.id ? <span className="small muted up-next">{pending ? "" : "Up next"}</span> : (
                    <button className="btn quiet small" onClick={() => choose(c)} disabled={busy} aria-label={`Choose ${c.name}`}>Connect</button>
                  )
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <section>
        <h2>What Claude leaves out</h2>
        <p style={{ marginTop: 8 }}>
          It doesn't read {listOf(KEPT_OUT.map((k) => (k.startsWith("HR") ? k : k.charAt(0).toLowerCase() + k.slice(1))))}. Everyone on your team can
          see what Claude read about their work, and correct it.
        </p>
      </section>
      <span className="sr-only" role="status">{int(setup.connected.length)} connected</span>
    </>
  );
}
