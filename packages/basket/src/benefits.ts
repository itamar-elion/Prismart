import { share, toAgorot, toBasisPoints, type Agorot } from './money.ts';
import type { Benefit } from './types.ts';

export type CompiledBenefit = {
  id: string;
  basisPoints: number;
  amount: Agorot;
  /** What is left of the monthly cap. */
  left: Agorot;
  minPurchase: Agorot;
  excluded: ReadonlySet<string>;
  shownOn: 'receipt' | 'card';
};

const plain = (code: string) => code.trim().replace(/^0+/, '');

/** The chain's benefits, those on the receipt first. */
export function benefitsAt(chain: string, benefits: Benefit[]): CompiledBenefit[] {
  const mine = benefits.filter((benefit) => benefit.chain === chain).map((benefit): CompiledBenefit => ({
    id: benefit.id,
    basisPoints: 'percent' in benefit.off ? toBasisPoints(benefit.off.percent) : 0,
    amount: 'amount' in benefit.off ? toAgorot(benefit.off.amount) : 0,
    left: benefit.monthlyCap ? Math.max(0, toAgorot(benefit.monthlyCap.amount) - toAgorot(benefit.monthlyCap.used)) : Infinity,
    minPurchase: toAgorot(benefit.minPurchase ?? 0),
    excluded: new Set((benefit.excludedCodes ?? []).map(plain)),
    shownOn: benefit.shownOn,
  }));
  return [...mine.filter((b) => b.shownOn === 'receipt'), ...mine.filter((b) => b.shownOn === 'card')];
}

/**
 * What each benefit takes off. Those on the receipt add up, each on what the ones before it left. A purchase is paid
 * with one card, so of those on the card only the best one counts.
 *
 * `eligible[i]` is the shelf total of the products benefit `i` applies to. `usedNow[i]` is what another basket of the
 * same trip already took from its monthly cap.
 */
export function benefitAmounts(benefits: CompiledBenefit[], eligible: ArrayLike<Agorot>, usedNow?: Agorot[]): Agorot[] {
  const out: Agorot[] = [];
  let given = 0;
  let best = -1;
  for (let i = 0; i < benefits.length; i++) {
    const benefit = benefits[i]!;
    const base = eligible[i]! - given; // cautious: as if all of it came off the products this one applies to
    let off = 0;
    if (base > 0 && base >= benefit.minPurchase) {
      off = Math.min(benefit.amount || share(base, benefit.basisPoints), base, Math.max(0, benefit.left - (usedNow?.[i] ?? 0)));
    }
    if (benefit.shownOn === 'receipt') given += off;
    else if (off > 0 && (best < 0 || off > out[best]!)) {
      if (best >= 0) out[best] = 0;
      best = i;
    } else off = 0;
    out.push(off);
  }
  return out;
}
