import { describe, expect, it } from 'vitest';
import { bonusPercent, coinPackTiers } from '../src/utils/coinPacks';

const packs = (totals: number[]) => totals.map((total_coins, index) => ({ id: index + 1, total_coins }));

describe('bonusPercent', () => {
  it('floors the whole percent', () => {
    expect(bonusPercent(500, 625)).toBe(125);
    expect(bonusPercent(300, 100)).toBe(33);
    expect(bonusPercent(1000, 5)).toBe(0);
  });
  it('is 0 without a bonus or base coins', () => {
    expect(bonusPercent(100, 0)).toBe(0);
    expect(bonusPercent(0, 10)).toBe(0);
  });
});

describe('coinPackTiers', () => {
  it('gives a single pack tier 1', () => {
    expect([...coinPackTiers(packs([100])).values()]).toEqual([1]);
  });
  it('spreads two packs over the first and last tier', () => {
    expect([...coinPackTiers(packs([100, 200])).values()]).toEqual([1, 6]);
  });
  it('spreads six packs over 1..6 by total coins regardless of input order', () => {
    const tiers = coinPackTiers(packs([600, 100, 300, 200, 500, 400]));
    expect([1, 2, 3, 4, 5, 6].map((id) => tiers.get(id))).toEqual([6, 1, 3, 2, 5, 4]);
  });
  it('keeps incoming order for equal totals and stays within 1..6', () => {
    const tiers = coinPackTiers(packs([100, 100, 100, 100, 100, 100, 100, 100]));
    const values = [1, 2, 3, 4, 5, 6, 7, 8].map((id) => tiers.get(id) as number);
    expect(values).toEqual([...values].sort((a, b) => a - b));
    expect(Math.min(...values)).toBe(1);
    expect(Math.max(...values)).toBe(6);
  });
});
