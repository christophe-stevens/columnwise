/**
 * Inverse standard normal CDF (probit function) via Peter Acklam's rational approximation
 * (relative error < 1.15e-9 across (0,1)). Used as the seed for the t-distribution quantile
 * approximation below.
 *
 * Reference: Peter J. Acklam, "An algorithm for computing the inverse normal cumulative
 * distribution function" (2003).
 */
export function inverseNormalCdf(p: number): number {
  if (p <= 0 || p >= 1) throw new RangeError('inverseNormalCdf: p must be in (0, 1)');

  const a = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.383577518672690e2, -3.066479806614716e1, 2.506628277459239e0];
  const b = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1];
  const c = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838e0, -2.549732539343734e0, 4.374664141464968e0, 2.938163982698783e0];
  const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996e0, 3.754408661907416e0];

  const pLow = 0.02425;
  const pHigh = 1 - pLow;

  if (p < pLow) {
    const q = Math.sqrt(-2 * Math.log(p));
    return (
      (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
      ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1)
    );
  }
  if (p <= pHigh) {
    const q = p - 0.5;
    const r = q * q;
    return (
      ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) /
      (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1)
    );
  }
  const q = Math.sqrt(-2 * Math.log(1 - p));
  return -(
    (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
    ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1)
  );
}

/**
 * Inverse Student's t CDF (t quantile function): exact closed forms for df=1 (Cauchy) and
 * df=2, and a Cornish-Fisher expansion in terms of the normal quantile for df>=3 — accurate
 * to ~3-4 decimal places even at moderate df (verified against textbook tables in
 * t-distribution.spec.ts, e.g. df=10, p=0.975 -> 2.228).
 *
 * Reference: Abramowitz & Stegun, Handbook of Mathematical Functions, formula 26.7.5.
 */
export function inverseT(p: number, df: number): number {
  if (p <= 0 || p >= 1) throw new RangeError('inverseT: p must be in (0, 1)');
  if (df < 1) throw new RangeError('inverseT: df must be >= 1');

  if (df === 1) {
    return Math.tan(Math.PI * (p - 0.5));
  }
  if (df === 2) {
    const alpha = 4 * p * (1 - p);
    return 2 * (p - 0.5) * Math.sqrt(2 / alpha);
  }

  const z = inverseNormalCdf(p);
  const v = df;
  const z2 = z * z;
  const z3 = z2 * z;
  const z5 = z3 * z2;
  const z7 = z5 * z2;
  const z9 = z7 * z2;

  const g1 = (z3 + z) / (4 * v);
  const g2 = (5 * z5 + 16 * z3 + 3 * z) / (96 * v ** 2);
  const g3 = (3 * z7 + 19 * z5 + 17 * z3 - 15 * z) / (384 * v ** 3);
  const g4 = (79 * z9 + 776 * z7 + 1482 * z5 - 1920 * z3 - 945 * z) / (92160 * v ** 4);

  return z + g1 + g2 + g3 + g4;
}

/** Two-tailed 95% critical value: inverseT(0.975, df). inverseT itself stays general for future confidence levels. */
export function tCriticalValue95(df: number): number {
  return inverseT(0.975, df);
}
