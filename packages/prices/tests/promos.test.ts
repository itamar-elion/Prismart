import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parsePromos } from '../src/promos.ts';

const item = (code: string, type: string, qty: string, price = '', rate = '', weighted = '0') =>
  `<PromotionItem><ItemCode>${code}</ItemCode><RewardType>${type}</RewardType><MinQty>${qty}</MinQty><DiscountRate>${rate}</DiscountRate><DiscountedPrice>${price}</DiscountedPrice><bIsWeighted>${weighted}</bIsWeighted></PromotionItem>`;
const grouped = (groups: string[], { club = '0 - כלל הלקוחות', coupon = '0', min = '' } = {}) => {
  const inside = groups.map((g) => `<Group><MinPurchaseAmount>${min}</MinPurchaseAmount><PromotionItems>${g}</PromotionItems></Group>`).join('');
  return parsePromos(`<Promotions><Promotion><PromotionID>1</PromotionID><PromotionDescription>x</PromotionDescription><PromotionStartDateTime>2026-12-01T00:00:00.000</PromotionStartDateTime><PromotionEndDateTime>2026-12-31T02:59:00.000</PromotionEndDateTime><ClubID>${club}</ClubID><AdditionalIsCoupon>${coupon}</AdditionalIsCoupon><Groups>${inside}</Groups></Promotion></Promotions>`)[0];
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

test('flat offers', () => {
  assert.deepEqual(flat('1', '2.00', '14.90')?.offer, { kind: 'price', qty: 2, total: 14.9 });
  assert.deepEqual(flat('9', '3.00', '', '10000')?.offer, { kind: 'more', qty: 2, get: 1, percent: 100 });
  assert.equal(flat('1', '2.00', '14.90')?.ends, '2026-12-31T23:59');
});
