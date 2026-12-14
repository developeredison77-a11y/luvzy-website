/** Number of coin picture tiers drawn in /images/coin-packs (tier-1.svg ... tier-6.svg). */
export const COIN_PACK_TIERS = 6;

/** Whole-percent bonus of a pack: floor(bonus * 100 / coins). 0 when there is no bonus or no base coins. */
export function bonusPercent(coins: number, bonusCoins: number): number {
  if (!(bonusCoins > 0) || !(coins > 0)) return 0;
  return Math.floor((bonusCoins * 100) / coins);
}

/**
 * Picture tier (1..6) for every pack id: packs are ranked by total coins ascending (ties keep their
 * incoming order) and spread evenly across the tiers. A single pack gets tier 1.
 */
export function coinPackTiers(packs: ReadonlyArray<{ id: number; total_coins: number }>): Map<number, number> {
  const ranked = packs.map((pack, index) => ({ pack, index })).sort((a, b) => a.pack.total_coins - b.pack.total_coins || a.index - b.index);
  const count = ranked.length;
  const tiers = new Map<number, number>();
  ranked.forEach(({ pack }, rank) => {
    tiers.set(pack.id, count <= 1 ? 1 : 1 + Math.round((rank * (COIN_PACK_TIERS - 1)) / (count - 1)));
  });
  return tiers;
}
