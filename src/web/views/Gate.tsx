import { useDemo, type ViewId } from "../context";
import { stepNumber, stepTitle, type Prerequisite } from "../steps";

/** Shown in place of a step whose earlier step hasn't happened yet. */
export function Gate({ view, gate }: { view: ViewId; gate: Prerequisite }) {
  const { state, live, go, catchUp } = useDemo();
  const busy = state.busy !== null;
  // With a key, the steps after this point would run live and cost money.
  const free = !live || stepNumber(view) <= stepNumber("rules");
  return (
    <>
      <header className="page-head">
        <h1>{stepTitle(view)}</h1>
        <p>{gate.reconnect ? "" : "This step comes later. "}{gate.need}</p>
      </header>
      <section className="actions">
        <button className="btn" onClick={() => go(gate.to)} disabled={busy}>Go to step {stepNumber(gate.to)}: {stepTitle(gate.to)}</button>
        {free && <button className="btn quiet" onClick={() => void catchUp(view)} disabled={busy}>Fill in the earlier steps for me</button>}
      </section>
    </>
  );
}
