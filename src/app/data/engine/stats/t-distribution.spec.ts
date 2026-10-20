import { describe, expect, it } from 'vitest';
import { inverseNormalCdf, inverseT, tCriticalValue95 } from './t-distribution';

describe('inverseNormalCdf', () => {
  it('matches the well-known z=1.959964 for p=0.975', () => {
    expect(inverseNormalCdf(0.975)).toBeCloseTo(1.959964, 4);
  });

  it('is symmetric around p=0.5', () => {
    expect(inverseNormalCdf(0.5)).toBeCloseTo(0, 6);
  });
});

describe('inverseT against textbook t-tables', () => {
  it('df=1 (Cauchy closed form): t(1, 0.975) ≈ 12.706', () => {
    expect(inverseT(0.975, 1)).toBeCloseTo(12.706, 2);
  });

  it('df=2 (closed form): t(2, 0.975) ≈ 4.303', () => {
    expect(inverseT(0.975, 2)).toBeCloseTo(4.303, 2);
  });

  it('df=5 (Cornish-Fisher expansion): t(5, 0.975) ≈ 2.571', () => {
    expect(inverseT(0.975, 5)).toBeCloseTo(2.571, 2);
  });

  it('df=10 (Cornish-Fisher expansion): t(10, 0.975) ≈ 2.228', () => {
    expect(inverseT(0.975, 10)).toBeCloseTo(2.228, 2);
  });

  it('df=30 (Cornish-Fisher expansion): t(30, 0.975) ≈ 2.042', () => {
    expect(inverseT(0.975, 30)).toBeCloseTo(2.042, 2);
  });

  it('converges toward the normal quantile as df grows large', () => {
    const large = inverseT(0.975, 1000);
    expect(large).toBeCloseTo(inverseNormalCdf(0.975), 2);
  });
});

describe('tCriticalValue95', () => {
  it('matches inverseT(0.975, df)', () => {
    expect(tCriticalValue95(10)).toBe(inverseT(0.975, 10));
  });
});
