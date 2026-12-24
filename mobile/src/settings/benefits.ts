import { CHAINS } from '@prismart/prices/chains';
import { MAX_AMOUNT } from './settings.ts';
import type { OwnBenefit } from './settings.ts';

/** A benefit as it is being filled in. */
export type Draft = { chain: string | null; kind: 'percent' | 'amount'; off: string; cap: string; shownOn: OwnBenefit['shownOn'] };

/** A number above zero, up to `max`, to the agora. null for anything else. */
function toNumber(text: string, max: number): number | null {
  const plain = text.trim().replace(',', '.');
  const number = /^\d*\.?\d*$/.test(plain) ? Math.round(Number(plain) * 100) / 100 : 0;
  return number > 0 && number <= max ? number : null;
}

export function draftOf(benefit?: OwnBenefit): Draft {
  if (!benefit) return { chain: null, kind: 'percent', off: '', cap: '', shownOn: 'receipt' };
  const { chain, off, cap, shownOn } = benefit;
  return {
    chain, shownOn, cap: cap === null ? '' : `${cap}`,
    ...('percent' in off ? { kind: 'percent', off: `${off.percent}` } : { kind: 'amount', off: `${off.amount}` }),
  };
}

/** null while something is missing or makes no sense. */
export function benefitOf({ chain, kind, off, cap, shownOn }: Draft, id: string): OwnBenefit | null {
  const number = toNumber(off, kind === 'percent' ? 100 : MAX_AMOUNT);
  const most = cap.trim() ? toNumber(cap, MAX_AMOUNT) : null;
  if (!chain || number === null || (cap.trim() && most === null)) return null;
  return { id, chain, off: kind === 'percent' ? { percent: number } : { amount: number }, cap: most, shownOn };
}

export function benefitText({ chain, off, cap, shownOn }: OwnBenefit): { title: string; details: string } {
  const name = CHAINS.find(({ key }) => key === chain)?.name ?? chain;
  return {
    title: 'percent' in off ? `${name}: ${off.percent}% הנחה` : `${name}: ${off.amount} ₪ הנחה לקנייה`,
    details: [shownOn === 'card' ? 'רק בחיוב הכרטיס' : 'בקבלה', cap === null ? '' : `עד ${cap} ₪ בחודש`].filter(Boolean).join(' · '),
  };
}
