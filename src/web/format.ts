export const pct = (x: number, digits = 1): string => `${(x * 100).toFixed(digits)}%`;
export const usd = (x: number): string => (x < 0.01 && x > 0 ? `$${x.toFixed(4)}` : `$${x.toFixed(2)}`);
export const int = (x: number): string => x.toLocaleString("en-US");
export const tokens = (x: number): string => (x >= 1_000_000 ? `${(x / 1_000_000).toFixed(2)}M` : x >= 1000 ? `${(x / 1000).toFixed(1)}k` : String(x));
export const seconds = (ms: number): string => (ms >= 60_000 ? `${(ms / 60_000).toFixed(1)} min` : `${(ms / 1000).toFixed(1)} s`);
