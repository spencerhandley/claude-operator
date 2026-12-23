import { useState } from "react";
import { connectorName } from "../../onboarding/company";
import { ASK_TIER_LABEL, type CheckId, type ScoredArea } from "../../onboarding/recommend";
import { K_FOR_TIER } from "../../core/ladder";

const COLUMNS: { id: CheckId; name: string }[] = [
  { id: "volume", name: "Enough examples" },
  { id: "agreement", name: "Team agrees" },
  { id: "actions", name: "Clear choices" },
  { id: "result", name: "Clear result" },
];

export function AreaTable({ ranked, pickId }: { ranked: ScoredArea[]; pickId: string | undefined }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <table className="grid areas">
      <thead>
        <tr><th>Job</th>{COLUMNS.map((c) => <th key={c.id}>{c.name}</th>)}<th className="num">Hours a week</th></tr>
      </thead>
      <tbody>
        {ranked.map((r) => {
          const isOpen = open === r.area.id;
          return [
            <tr key={r.area.id} className={r.area.id === pickId ? "pick" : undefined}>
              <td>
                <button className="link" onClick={() => setOpen(isOpen ? null : r.area.id)} aria-expanded={isOpen}>{r.area.name}</button>
                <div className="small muted">{r.area.team}</div>
              </td>
              {r.missing.length > 0 ? (
                <td colSpan={4} className="muted">Not scored. Needs {r.missing.map(connectorName).join(" and ")}.</td>
              ) : (
                r.checks.map((c) => <td key={c.id}><span className={`tag ${c.pass ? "executed" : "asked"}`}>{c.pass ? "Yes" : "Not yet"}</span></td>)
              )}
              <td className="num">{r.missing.length > 0 ? "" : r.area.hoursPerWeek}</td>
            </tr>,
            isOpen && r.missing.length === 0 && (
              <tr key={`${r.area.id}-why`}>
                <td colSpan={6}>
                  <ul className="observations">
                    {r.checks.map((c) => <li key={c.id}>{c.detail}.</li>)}
                    <li>{ASK_TIER_LABEL[r.area.tier]}, so the test would ask Claude about each case {K_FOR_TIER[r.area.tier]} times.</li>
                  </ul>
                </td>
              </tr>
            ),
          ];
        })}
      </tbody>
    </table>
  );
}
