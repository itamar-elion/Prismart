import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parsePromos } from '../src/promos.ts';

const item = (code: string, type: string, qty: string, price = '', rate = '', weighted = '0') =>
  `<PromotionItem><ItemCode>${code}</ItemCode><RewardType>${type}</RewardType><MinQty>${qty}</MinQty><DiscountRate>${rate}</DiscountRate><DiscountedPrice>${price}</DiscountedPrice><bIsWeighted>${weighted}</bIsWeighted></PromotionItem>`;
const grouped = (groups: string[], { club = '0 - כלל הלקוחות', coupon = '0', min = '', description = 'x', limit = '0', days = '' } = {}) => {
  const inside = groups.map((g) => `<Group><MinPurchaseAmount>${min}</MinPurchaseAmount><PromotionItems>${g}</PromotionItems></Group>`).join('');
  return parsePromos(`<Promotions><Promotion><PromotionID>1</PromotionID><PromotionDescription>${description}</PromotionDescription><PromotionDays>${days}</PromotionDays><RedemptionLimit>${limit}</RedemptionLimit><PromotionStartDateTime>2026-12-01T00:00:00.000</PromotionStartDateTime><PromotionEndDateTime>2026-12-31T02:59:00.000</PromotionEndDateTime><ClubID>${club}</ClubID><AdditionalIsCoupon>${coupon}</AdditionalIsCoupon><Groups>${inside}</Groups></Promotion></Promotions>`)[0];
};
const flat = (type: string, qty: string, price = '', rate = '') =>
  parsePromos(`<Promotion><PromotionId>9</PromotionId><PromotionEndDate>2026-12-31</PromotionEndDate><PromotionEndHour>23:59:00</PromotionEndHour><RewardType>${type}</RewardType><MinQty>${qty}</MinQty><DiscountedPrice>${price}</DiscountedPrice><DiscountRate>${rate}</DiscountRate><PromotionItems><Item><ItemCode>0729</ItemCode></Item></PromotionItems><Clubs><ClubId>0</ClubId></Clubs></Promotion>`)[0];

test('grouped offers', () => {
  assert.deepEqual(grouped([item('0729', '3', '1', '4.90')])?.offer, { kind: 'price', qty: 1, total: 4.9 });
  assert.deepEqual(grouped([item('0729', '10', '3.00', '10.00') + item('730', '10', '3.00', '10.00')])?.codes, ['729', '730']);
  assert.deepEqual(grouped([item('729', '2', '1', '', '30.00')])?.offer, { kind: 'percent', percent: 30 });
  assert.deepEqual(grouped([item('729', '0', '2.00'), item('729', '1', '1.00', '0', '100')])?.offer, { kind: 'more', qty: 2, get: 1, percent: 100 });
  assert.deepEqual(grouped([item('729', '0', '1'), item('729', '10', '1', '2.45', '50.00')])?.offer, { kind: 'more', qty: 1, get: 1, percent: 50 });
});

test('conditions are kept, not dropped', () => {
  const deal = item('729', '3', '1', '4.90');
  assert.deepEqual(grouped([deal])?.clubs, []);
  assert.deepEqual(grouped([deal], { club: '2 - מועדון' })?.clubs, ['2 - מועדון']);
  assert.deepEqual(grouped([deal], { club: '' })?.clubs, ['?']);
  assert.equal(grouped([item('0000', '0', '1'), deal], { min: '75.00' })?.minBasket, 75);
  assert.equal(grouped([deal])?.ends, '2026-12-31T02:59');
});

test('what can not be counted on is left out', () => {
  assert.equal(grouped([item('729', '3', '1', '4.90')], { coupon: '1' }), undefined);
  assert.equal(grouped([item('729', '10', '0.01', '79.90', '', '1')]), undefined);
  assert.equal(grouped([item('729', '3', '1', '4.90') + item('730', '3', '1', '9.90')]), undefined);
  assert.equal(grouped([item('729', '0', '1'), item('800', '1', '1', '0', '100')]), undefined);
});

test('how many times it can be used is read from wherever the chain says it', () => {
  const [one, pair] = [item('729', '3', '1', '4.90'), item('729', '10', '2.00', '95.00')];
  const most = (max: string, deal = pair) => deal.replace('</MinQty>', `</MinQty><MaxQty>${max}</MaxQty>`);
  assert.deepEqual(grouped([one], { limit: '2' })?.offer, { kind: 'price', qty: 1, total: 4.9, times: 2 });
  // Yohananof on 2026-12-24: the limit field counts uses, and the name counts units.
  assert.equal(grouped([pair], { limit: '2', description: 'מטרנה 700 גרם עד 4 יח מעל 75' })?.offer.times, 2);
  assert.equal(grouped([pair], { description: 'מטרנה 700 גרם עד 4 יח מעל 75' })?.offer.times, 2);
  assert.equal(grouped([pair], { limit: '3', description: 'עד 2 ללקוח' })?.offer.times, 1, 'the stricter of the two');
  assert.equal(grouped([most('5')])?.offer.times, 2);
  assert.equal(grouped([item('729', '2', '1', '', '30.00')], { limit: '1' })?.offer.times, 1);
  for (const description of ['סוכריות עד 100 גרם', 'מגבונים עד 72 יחידות', 'קשקבל גלעד 200 גרם']) {
    assert.deepEqual(grouped([one], { description })?.offer, { kind: 'price', qty: 1, total: 4.9 }, description);
  }
});

test('a limit that can not be kept to leaves the promotion out', () => {
  const pair = item('729', '10', '2', '95.00');
  assert.equal(grouped([pair], { limit: '3.5' }), undefined);
  assert.equal(grouped([pair], { description: 'עד 1 יח' }), undefined);
  assert.equal(grouped([pair], { description: 'מבצע מוגבל בכמות' }), undefined);
  const gift = item('729', '1', '1', '0', '100').replace('</MinQty>', '</MinQty><MaxQty>1</MaxQty>');
  assert.equal(grouped([item('729', '0', '2'), gift]), undefined);
  assert.equal(grouped([pair], { days: '1,2,4,5,6,7' }), undefined, 'not on every day of the week');
  assert.ok(grouped([pair], { days: '1,2,3,4,5,6,7' }));
  assert.equal(grouped([item('729', '2', '1', '', '5')], { description: 'תו זהב 5% הנחה מותג שופרסל' }), undefined, 'only for who pays with that voucher');
});

test('flat offers', () => {
  assert.deepEqual(flat('1', '2.00', '14.90')?.offer, { kind: 'price', qty: 2, total: 14.9 });
  assert.deepEqual(flat('9', '3.00', '', '10000')?.offer, { kind: 'more', qty: 2, get: 1, percent: 100 });
  assert.equal(flat('1', '2.00', '14.90')?.ends, '2026-12-31T23:59');
});

test('superpharm writes that a promotion is for everyone in its own way', () => {
  const group = item('7290122161410', '3', '1.00', '79.90');
  assert.deepEqual(grouped([group], { club: '0=אין' })!.clubs, []);
  assert.deepEqual(grouped([group], { club: '2=לייף סטייל' })!.clubs, ['2=לייף סטייל']);
});
