import { passAtK, passHatK } from "../core/stats";
import { pct } from "./format";

/** Cases per month. The sealed months are drawn hatched until a promotion test opens them. */
export function HistoryChart({ months, opened }: { months: { month: number; cases: number; sealed: boolean }[]; opened: boolean }) {
  const w = 760;
  const h = 190;
  const pad = { l: 34, r: 8, t: 16, b: 30 };
  const max = Math.max(...months.map((m) => m.cases)) * 1.1;
  const bw = (w - pad.l - pad.r) / months.length;
  const y = (v: number) => pad.t + (h - pad.t - pad.b) * (1 - v / max);
  const firstSealed = months.findIndex((m) => m.sealed);
  return (
    <svg className="chart" viewBox={`0 0 ${w} ${h}`} role="img" aria-label="Failed payments per month: 15 training months and 3 sealed months">
      <defs>
        <pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="6" height="6" fill="var(--seal-soft)" />
          <line x1="0" y1="0" x2="0" y2="6" stroke="var(--seal-mark)" strokeWidth="2" />
        </pattern>
      </defs>
      {[0, 50, 100].map((v) => (
        <g key={v}>
          <line x1={pad.l} x2={w - pad.r} y1={y(v)} y2={y(v)} stroke="var(--rule)" />
          <text x={pad.l - 6} y={y(v) + 4} textAnchor="end">{v}</text>
        </g>
      ))}
      {months.map((m, i) => (
        <g key={m.month}>
          <rect
            x={pad.l + i * bw + 3}
            width={bw - 6}
            y={y(m.cases)}
            height={y(0) - y(m.cases)}
            rx="2"
            fill={m.sealed ? (opened ? "var(--seal-mark)" : "url(#hatch)") : "var(--clay)"}
          />
          <text x={pad.l + i * bw + bw / 2} y={h - 12} textAnchor="middle">{m.month}</text>
        </g>
      ))}
      {firstSealed > 0 && (
        <>
          <line x1={pad.l + firstSealed * bw} x2={pad.l + firstSealed * bw} y1={4} y2={h - pad.b} stroke="var(--seal-mark)" strokeDasharray="3 3" />
          <text x={pad.l + firstSealed * bw + 6} y={12} style={{ fill: "var(--seal)", fontWeight: 600 }}>
            {opened ? "sealed, opened once" : "sealed"}
          </text>
        </>
      )}
      <text x={w - pad.r} y={h - 0} textAnchor="end">month</text>
    </svg>
  );
}

/**
 * pass^k and pass@k for k = 1..n on the same results. pass^k is the share of
 * cases right on all k tries; pass@k is the share right on at least one.
 * An agent that acts every time needs the first, so the bar sits on it.
 */
export function PassCurve({ counts, tries, bar, k }: { counts: number[]; tries: number; bar: number; k: number }) {
  const w = 760;
  const h = 240;
  const pad = { l: 44, r: 110, t: 14, b: 32 };
  const ks = Array.from({ length: tries }, (_, i) => i + 1);
  const hat = ks.map((j) => passHatK(counts, tries, j));
  const at = ks.map((j) => passAtK(counts, tries, j));
  // Fit the axis to the data and the bar, so a small drop in pass^k is visible.
  const lo = Math.max(0, Math.floor((Math.min(bar, ...hat) - 0.03) * 50) / 50);
  const x = (j: number) => pad.l + ((w - pad.l - pad.r) * (j - 1)) / (tries - 1);
  const y = (v: number) => pad.t + (h - pad.t - pad.b) * (1 - (v - lo) / (1 - lo));
  const path = (vals: number[]) => vals.map((v, i) => `${i ? "L" : "M"}${x(i + 1).toFixed(1)},${y(v).toFixed(1)}`).join("");
  const ticks = [lo, (lo + 1) / 2, 1].map((v) => Math.round(v * 100) / 100);
  return (
    <svg className="chart" viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`pass^k falls from ${pct(hat[0] ?? 0)} to ${pct(hat[tries - 1] ?? 0)} as k grows; pass@k rises`}>
      {ticks.map((v) => (
        <g key={v}>
          <line x1={pad.l} x2={w - pad.r} y1={y(v)} y2={y(v)} stroke="var(--rule)" />
          <text x={pad.l - 6} y={y(v) + 4} textAnchor="end">{pct(v, 0)}</text>
        </g>
      ))}
      {[1, 4, 8, 12, 16].filter((j) => j <= tries).map((j) => (
        <text key={j} x={x(j)} y={h - 12} textAnchor="middle">k={j}</text>
      ))}
      <line x1={pad.l} x2={w - pad.r} y1={y(bar)} y2={y(bar)} stroke="var(--ink)" strokeDasharray="5 4" />
      <text x={w - pad.r + 6} y={y(bar) + 4} style={{ fill: "var(--ink)", fontWeight: 600 }}>owner's bar</text>
      <path d={path(at)} fill="none" stroke="var(--ink-3)" strokeWidth="2" strokeDasharray="2 4" />
      <text x={w - pad.r + 6} y={Math.min(y(at[tries - 1] ?? 1), y(hat[tries - 1] ?? 0) - 14) + 4}>pass@k</text>
      <path d={path(hat)} fill="none" stroke="var(--clay)" strokeWidth="3" />
      <circle cx={x(k)} cy={y(hat[k - 1] ?? 0)} r="5" fill="var(--clay)" />
      <text x={w - pad.r + 6} y={y(hat[tries - 1] ?? 0) + 4} style={{ fill: "var(--clay-text)", fontWeight: 600 }}>pass^k</text>
    </svg>
  );
}
