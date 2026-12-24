// Promotions come in two layouts. Grouped: Promotion > Groups > Group > PromotionItems > PromotionItem, where every
// item carries the reward; two groups mean "buy the first, get a discount on the second". Flat: the reward sits on the
// promotion and the items are a plain list. Coupons, gifts of another product and deals by weight are left out.
import { plainCode, toNumber } from './parse.ts';
import { blocks, fields, texts, without } from './xml.ts';

export type Offer =
  /** `qty` units for `total`. */
  | { kind: 'price'; qty: number; total: number }
  | { kind: 'percent'; percent: number }
  /** Buy `qty`, and `get` more of the same come at `percent` off. */
  | { kind: 'more'; qty: number; get: number; percent: number };

export type Promo = {
  id: string;
  description: string;
  /** Israel time, `YYYY-MM-DDTHH:MM`, as published. */
  starts: string | null;
  ends: string;
  /** Clubs and cards it is limited to, as the chain writes them. Empty: everyone. */
  clubs: string[];
  /** The purchase has to reach this much. 0: no condition. */
  minBasket: number;
  codes: string[];
  offer: Offer;
};

type Fields = Record<string, string>;
const whole = (n: number, max: number) => Number.isInteger(n) && n >= 1 && n <= max;

function percentOff(value: string | undefined): number | null {
  let rate = toNumber(value);
  if (rate === null) return null;
  if (rate > 100) rate /= 100; // some write 100% as 10000
  return rate > 0 && rate <= 100 ? rate : null;
}

function price(qty: number, total: number | null): Offer | null {
  return total && total > 0 && whole(qty, 100) ? { kind: 'price', qty, total } : null;
}

function percent(rate: string | undefined): Offer | null {
  const off = percentOff(rate);
  return off && off < 100 ? { kind: 'percent', percent: off } : null;
}

function more(qty: number, get: number, rate: string | undefined): Offer | null {
  const off = percentOff(rate);
  return off && whole(qty, 10) && whole(get, 10) ? { kind: 'more', qty, get, percent: off } : null;
}

function oneGroup(item: Fields): Offer | null {
  if (item.bisweighted === '1') return null;
  const qty = toNumber(item.minqty) || 1;
  const total = toNumber(item.discountedprice);
  switch (item.rewardtype) {
    case '3': return price(1, total); // the price of one, whatever the quantity it starts from
    case '1':
    case '10': return price(Math.max(qty, 1), total);
    case '2': return qty <= 1 ? percent(item.discountrate) : null;
    default: return null;
  }
}

function grouped(block: string): { offer: Offer | null; codes: string[] } {
  const groups = [...blocks(block, 'group')]
    .map((group) => [...blocks(group, 'promotionitem')].map(fields).filter((item) => plainCode(item.itemcode)))
    .filter((items) => items.length > 0); // a group of code 0 only says how large the basket has to be
  const codesOf = (items: Fields[]) => items.map((item) => plainCode(item.itemcode));

  if (groups.length === 1) {
    const [items] = groups as [Fields[]];
    // Each item carries its own reward. When they differ, one offer can't speak for all of them.
    const reward = (f: Fields) => [f.rewardtype, f.minqty, f.discountedprice, f.discountrate, f.bisweighted].join('|');
    const same = items[0]!.rewardtype === '2' || items.every((item) => reward(item) === reward(items[0]!));
    return { offer: same ? oneGroup(items[0]!) : null, codes: codesOf(items) };
  }
  if (groups.length === 2) {
    const [buy, get] = groups as [Fields[], Fields[]];
    if (!buy.every((item) => item.rewardtype === '0')) return { offer: null, codes: [] };
    const discounted = new Set(codesOf(get));
    return {
      offer: more(toNumber(buy[0]!.minqty) || 1, toNumber(get[0]!.minqty) || 1, get[0]!.discountrate),
      codes: codesOf(buy).filter((code) => discounted.has(code)),
    };
  }
  return { offer: null, codes: [] };
}

function flat(block: string, own: Fields): { offer: Offer | null; codes: string[] } {
  const codes = [...blocks(block, 'item')].map((item) => plainCode(fields(item).itemcode)).filter(Boolean);
  const qty = toNumber(own.minqty) || 1;
  if (own.isweightedpromo === '1') return { offer: null, codes };
  if (own.rewardtype === '1') return { offer: price(qty, toNumber(own.discountedprice)), codes };
  if (own.rewardtype === '2') return { offer: qty <= 1 ? percent(own.discountrate) : null, codes };
  if (own.rewardtype === '9') return { offer: more(qty - 1, 1, own.discountrate), codes };
  return { offer: null, codes };
}

function moment(date: string | undefined, hour: string | undefined, otherwise: string): string | null {
  if (!/^\d{4}-\d\d-\d\d/.test(date ?? '')) return null;
  const time = [hour?.slice(0, 5), date!.slice(11, 16), otherwise].find((t) => /^\d\d:\d\d$/.test(t ?? ''));
  return `${date!.slice(0, 10)}T${time}`;
}

export function parsePromos(xml: string): Promo[] {
  const out = new Map<string, Promo>();
  for (const block of blocks(xml, 'promotion')) {
    if (texts(block, 'additionaliscoupon').includes('1')) continue;
    const own = fields(without(without(block, 'groups'), 'promotionitems'));
    const { offer, codes } = /<group[\s>]/i.test(block) ? grouped(block) : flat(block, own);
    const ends = moment(own.promotionenddatetime || own.promotionenddate, own.promotionendhour, '23:59');
    if (!offer || !codes.length || !ends) continue;

    const clubs = texts(block, 'clubid').filter(Boolean);
    const everyone = clubs.length > 0 && clubs.every((club) => /^0(\s*-\s*כלל הלקוחות)?$/.test(club));
    const amounts = [...texts(block, 'minpurchaseamount'), ...texts(block, 'minpurchaseamnt')].map((t) => toNumber(t) ?? 0);
    const id = own.promotionid || `${own.promotiondescription}|${ends}`;
    out.set(id, {
      id,
      description: own.promotiondescription ?? '',
      starts: moment(own.promotionstartdatetime || own.promotionstartdate, own.promotionstarthour, '00:00'),
      ends,
      clubs: everyone ? [] : clubs.length ? clubs : ['?'], // not said: don't promise it to everyone
      minBasket: Math.max(0, ...amounts),
      codes: [...new Set(codes)],
      offer,
    });
  }
  return [...out.values()];
}
