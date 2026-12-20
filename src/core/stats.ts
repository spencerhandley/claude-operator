/**
 * The statistics behind a promotion decision. Small on purpose: each function
 * is a formula a reviewer can check by hand.
 */

/** Two-sided 95% normal quantile. */
export const Z95 = 1.959963984540054;
/** One-sided 95% normal quantile, for "worse than predicted" checks. */
export const Z95_ONE_SIDED = 1.6448536269514722;
/** 80% power. */
export const Z_POWER_80 = 0.8416212335729143;

/**
 * Lower end of the Wilson score interval. Unlike the plain normal interval it
 * stays inside [0, 1] and behaves near 0 and 1, which is where pass^k lives.
 * Example from the proposal: 48 of 50 gives about 0.865.
 */
export function wilsonLowerBound(successes: number, n: number, z = Z95): number {
  if (n <= 0) return 0;
  if (successes < 0 || successes > n) throw new RangeError("successes must be within [0, n]");
  const p = successes / n;
  const z2 = z * z;
  const center = p + z2 / (2 * n);
  const margin = z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n));
  return Math.max(0, (center - margin) / (1 + z2 / n));
}

export function wilsonUpperBound(successes: number, n: number, z = Z95): number {
  if (n <= 0) return 1;
  return 1 - wilsonLowerBound(n - successes, n, z);
}

function binomial(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return r;
}

/**
 * pass^k for a set of cases, each tried n times with c correct.
 * For each case the chance that k tries drawn from its n are all right is
 * C(c, k) / C(n, k); pass^k is the mean over cases (the unbiased estimator
 * used by tau-bench). With k = n it is simply the share of cases right on
 * every try. pass^1 is mean per-try accuracy.
 */
export function passHatK(correctCounts: readonly number[], triesPerCase: number, k: number): number {
  if (k < 1 || k > triesPerCase) throw new RangeError(`k must be within [1, ${triesPerCase}]`);
  if (correctCounts.length === 0) return 0;
  const denom = binomial(triesPerCase, k);
  let sum = 0;
  for (const c of correctCounts) sum += binomial(c, k) / denom;
  return sum / correctCounts.length;
}

/**
 * pass@k, for contrast: the chance at least one of k tries is right. It rises
 * with k while pass^k falls, which is why it suits code generation (keep the
 * one that passes) and not an agent that acts every time.
 */
export function passAtK(correctCounts: readonly number[], triesPerCase: number, k: number): number {
  if (correctCounts.length === 0) return 0;
  const denom = binomial(triesPerCase, k);
  let sum = 0;
  for (const c of correctCounts) sum += 1 - binomial(triesPerCase - c, k) / denom;
  return sum / correctCounts.length;
}

/**
 * Live decisions needed to notice, with 80% power at one-sided 5%, that the
 * true error rate is double the predicted one. Normal approximation to the
 * one-sample binomial test.
 */
export function sampleSizeToDetectDoubling(predictedErrorRate: number): number {
  const p0 = predictedErrorRate;
  if (!(p0 > 0 && p0 < 0.5)) throw new RangeError("predicted error rate must be in (0, 0.5)");
  const p1 = 2 * p0;
  const num = Z95_ONE_SIDED * Math.sqrt(p0 * (1 - p0)) + Z_POWER_80 * Math.sqrt(p1 * (1 - p1));
  return Math.ceil((num / (p1 - p0)) ** 2);
}

/**
 * The most errors a live sample of n can show while staying "inside what
 * pass^1 predicts": the one-sided 95% upper limit of a binomial with the
 * predicted error rate. Computed exactly, not by approximation, because live
 * samples are small.
 */
export function maxErrorsInsidePrediction(n: number, predictedErrorRate: number, alpha = 0.05): number {
  const p = Math.min(Math.max(predictedErrorRate, 0), 1);
  let cumulative = 0;
  for (let x = 0; x <= n; x++) {
    cumulative += binomial(n, x) * p ** x * (1 - p) ** (n - x);
    if (cumulative >= 1 - alpha) return x;
  }
  return n;
}
