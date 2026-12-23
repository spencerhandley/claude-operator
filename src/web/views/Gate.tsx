import type { ViewId } from "../context";
import { useDemo } from "../context";

/** Shown in place of a screen whose earlier step has not happened yet. */
export function Gate({ title, need, to, action }: { title: string; need: string; to: ViewId; action: string }) {
  const { go } = useDemo();
  return (
    <>
      <header className="page-head"><h1>{title}</h1></header>
      <div className="notice actions">
        <span>{need}</span>
        <button className="btn quiet small" onClick={() => go(to)}>{action}</button>
      </div>
    </>
  );
}
