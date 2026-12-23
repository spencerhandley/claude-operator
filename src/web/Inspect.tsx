import { useId, useState, type ReactNode } from "react";

/** A button that opens the evidence under a page's plain answer. */
export function Inspect({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <>
      <section className="inspect-toggle">
        <button className="btn quiet" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>{open ? "Hide the details" : label}</button>
      </section>
      <div id={id} className="inspect" hidden={!open}>{open && children}</div>
    </>
  );
}
