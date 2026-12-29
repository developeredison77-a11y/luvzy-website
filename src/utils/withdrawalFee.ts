/** Preview of a host withdrawal's service fee, in integer paise. The server's figures are the ones that count. */
export type WithdrawalFeePreview = { feePaise: number; handlingPaise: number; netPaise: number };

/** Paise for a plain rupee amount with up to two decimals; null for anything else. */
export function rupeesToPaise(amount: string): number | null {
  const match = /^(\d*)(?:\.(\d{0,2}))?$/.exec(amount.trim());
  if (!match || !(match[1] || match[2])) return null;
  const paise = Number(match[1] || '0') * 100 + Number((match[2] ?? '').padEnd(2, '0'));
  return Number.isSafeInteger(paise) ? paise : null;
}

/** Fee rounds half up to the paisa. Null when the amount cannot be previewed. */
export function previewWithdrawalFee(amount: string, basisPoints: number, handlingCharge = '0.00'): WithdrawalFeePreview | null {
  const grossPaise = rupeesToPaise(amount);
  const handlingPaise = rupeesToPaise(handlingCharge);
  if (grossPaise == null || grossPaise <= 0 || handlingPaise == null || !Number.isSafeInteger(grossPaise * basisPoints + 5000)) return null;
  const feePaise = Math.floor((grossPaise * basisPoints + 5000) / 10000);
  const netPaise = grossPaise - feePaise - handlingPaise;
  return netPaise < 0 ? null : { feePaise, handlingPaise, netPaise };
}
