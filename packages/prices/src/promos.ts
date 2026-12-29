// Promotions come in two layouts. Grouped: Promotion > Groups > Group > PromotionItems > PromotionItem, where every
// item carries the reward; two groups mean "buy the first, get a discount on the second". Flat: the reward sits on the
// promotion and the items are a plain list. Coupons, gifts of another product and deals by weight are left out, and so is
// whatever has a condition that can't be read for certain: better a high estimate than a price the till won't give.
import { plainCode, toNumber } from './parse.ts';
import { blocks, fields, texts, without } from './xml.ts';

export type Offer = Reward & {
  /** How many times one purchase can use it: sets for `price` and `more`, units for `percent`. Not there: no limit. */
  times?: number;
};

type Reward =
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

function price(qty: number, total: number | null): Reward | null {
  return total && total > 0 && whole(qty, 100) ? { kind: 'price', qty, total } : null;
}

function percent(rate: string | undefined): Reward | null {
  const off = percentOff(rate);
  return off && off < 100 ? { kind: 'percent', percent: off } : null;
}

function more(qty: number, get: number, rate: string | undefined): Reward | null {
  const off = percentOff(rate);
  return off && whole(qty, 10) && whole(get, 10) ? { kind: 'more', qty, get, percent: off } : null;
}

function oneGroup(item: Fields): Reward | null {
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

function grouped(block: string): { offer: Reward | null; codes: string[] } {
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

function flat(block: string, own: Fields): { offer: Reward | null; codes: string[] } {
  const codes = [...blocks(block, 'item')].map((item) => plainCode(fields(item).itemcode)).filter(Boolean);
  const qty = toNumber(own.minqty) || 1;
  if (own.isweightedpromo === '1') return { offer: null, codes };
  if (own.rewardtype === '1') return { offer: price(qty, toNumber(own.discountedprice)), codes };
  if (own.rewardtype === '2') return { offer: qty <= 1 ? percent(own.discountrate) : null, codes };
  if (own.rewardtype === '9') return { offer: more(qty - 1, 1, own.discountrate), codes };
  return { offer: null, codes };
}

/**
 * How many times it can be used; Infinity: no limit; null: there is one that can't be kept to. The files say it in up to
 * three places. RedemptionLimit counts uses. MaxQty counts units, and so does the name: "עד 4 יח" is two uses of 2 for 95.
 */
function limitOf(block: string, offer: Reward, description: string): number | null {
  const uses = texts(block, 'redemptionlimit').map((text) => toNumber(text) ?? 0).filter((n) => n > 0);
  const most = texts(block, 'maxqty').map((text) => toNumber(text) ?? 0).filter((n) => n > 0);
  const named = /עד\s*(\d{1,2})\s*(?:יח(?:['׳]|\s|$)|(?:יח\S*\s*)?ל(?:לקוח|קני))/.exec(description);
  if (!named && /מוגבל|הגבלה/.test(description)) return null;
  // In "buy these, get those" it isn't said which of the two the units are of.
  if (offer.kind === 'more' && (most.length || named)) return null;
  const size = offer.kind === 'price' ? offer.qty : 1;
  const units = [...most, ...(named ? [Number(named[1])] : [])];
  const times = Math.min(...uses, ...units.map((n) => Math.floor(n / size)));
  return times === Infinity || (Number.isInteger(times) && times >= 1) ? times : null;
}

/** Runs only on some days of the week, or only for who pays with a voucher that the chain sells. */
function isPartial(block: string, description: string): boolean {
  const days = new Set((texts(block, 'promotiondays')[0] ?? '').match(/[1-7]/g));
  return (days.size > 0 && days.size < 7) || /תו זהב/.test(description);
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
    const description = own.promotiondescription ?? '';
    if (!offer || !codes.length || !ends || isPartial(block, description)) continue;
    const times = limitOf(block, offer, description);
    if (times === null) continue;

    const clubs = texts(block, 'clubid').filter(Boolean);
    const everyone = clubs.length > 0 && clubs.every((club) => /^0(\s*-\s*כלל הלקוחות|=אין)?$/.test(club));
    const amounts = [...texts(block, 'minpurchaseamount'), ...texts(block, 'minpurchaseamnt')].map((t) => toNumber(t) ?? 0);
    const id = own.promotionid || `${own.promotiondescription}|${ends}`;
    out.set(id, {
      id,
      description,
      starts: moment(own.promotionstartdatetime || own.promotionstartdate, own.promotionstarthour, '00:00'),
      ends,
      clubs: everyone ? [] : clubs.length ? clubs : ['?'], // not said: don't promise it to everyone
      minBasket: Math.max(0, ...amounts),
      codes: [...new Set(codes)],
      offer: times === Infinity ? offer : { ...offer, times },
    });
  }
  return [...out.values()];
}
