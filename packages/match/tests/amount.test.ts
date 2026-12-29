import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { amountOf, comparableAmount, findMatch, inUnit, itemKey, keyFor, optionsFor, renamed, step, together, toLines, withAmount } from '../src/index.ts';
import type { Choice, Found } from '../src/index.ts';
import { looseOf } from '../src/loose.ts';

const of = (name: string, quantity = 1, choice?: Choice) => amountOf({ name, quantity }, choice);
const short = (name: string, quantity = 1) => { const { unit, value, said, title } = of(name, quantity); return [title, unit, value, said]; };
const choice = (more: Partial<Choice>): Choice => ({ label: 'x', anyBrand: true, byWeight: true, barcodes: ['1'], chainCodes: {}, ...more });
const till = (name: string, quantity: number, more: Partial<Choice>) => {
  const one = choice(more);
  return toLines([{ id: 'a', name, quantity, place: null }], [{ name: keyFor(name, one.byWeight), choice: one, at: 1 }]);
};

describe('how much a name and a number say', () => {
  test('fruit and vegetables are counted, and weighed only when a weight is written', () => {
    assert.deepEqual(short('מלפפון', 3), ['מלפפון', 'piece', 3, true]);
    assert.equal(of('מלפפון', 3).grams, 330);
    assert.deepEqual(short('2 קילו עגבניות'), ['עגבניות', 'kilo', 2000, true]);
    assert.deepEqual(short('עגבניות 500 גרם', 2), ['עגבניות', 'kilo', 1000, true]);
    assert.deepEqual(short('חצי ק״ג גזר'), ['גזר', 'kilo', 500, true]);
    assert.deepEqual(short('קילו וחצי של בצל'), ['בצל', 'kilo', 1500, true]);
    assert.deepEqual(short('שלוש עגבניות'), ['עגבניות', 'piece', 3, true]);
  });
  test('without an amount it is the usual one, unless one was meant', () => {
    assert.deepEqual(short('תפוזים'), ['תפוזים', 'piece', 4, false]);
    assert.deepEqual(short('תפוז'), ['תפוז', 'piece', 1, true]);
    assert.deepEqual(short('1 בצל'), ['בצל', 'piece', 1, true]);
    assert.deepEqual(short('כרוב'), ['כרוב', 'piece', 1, true]);
  });
  test('cherry tomatoes come in boxes, whether the box is written or not', () => {
    for (const name of ['קופסת עגבניות שרי', 'עגבניות שרי', 'קופסה של עגבניות שרי']) {
      assert.deepEqual(short(name), ['עגבניות שרי', 'box', 1, true], name);
      assert.equal(itemKey(name), itemKey('עגבניות שרי'), name);
    }
    assert.deepEqual(short('קופסאות עגבניות שרי', 2), ['עגבניות שרי', 'box', 2, true]);
    assert.notEqual(itemKey('קופסת שימורים'), itemKey('שימורים'));
  });
  test('another product with the same word is left alone', () => {
    for (const name of ['עגבניות מרוסקות', 'פלפל שחור', 'פלפל לבן', 'בצל ירוק', 'מלפפון חמוץ', 'רסק עגבניות', 'תפוחי אדמה קפואים', 'חלב', 'קילו קמח', 'תות עץ']) {
      assert.deepEqual(short(name, 2), [name, 'count', 2, true], name);
    }
    for (const name of ['פלפל אדום', 'עגבניות מגי', 'תפוחים ירוקים', 'בצל סגול', 'אבוקדו האס']) assert.equal(of(name, 2).unit, 'piece', name);
    assert.equal(looseOf([]), null);
  });
  test('what is sold by weight and not by the piece is in kilograms', () => {
    assert.deepEqual([of('חזה עוף', 1, choice({})).grams, of('200 גרם גבינה צהובה', 1, choice({})).grams], [1000, 200]);
    assert.equal(of('200 גרם גבינה צהובה', 1, choice({})).title, 'גבינה צהובה');
  });
});

test('an amount that was written is read back the same', () => {
  for (const title of ['בצל', 'תפוזים', 'תפוז', 'עגבניות שרי', 'פלפל אדום', 'מלפפונים']) {
    const [unit] = of(title).units;
    for (const amount of [{ unit: unit!, value: 1 }, { unit: unit!, value: 2 }, { unit: unit!, value: 12 },
      ...[100, 250, 500, 750, 1000, 1500, 12_500].map((value) => ({ unit: 'kilo' as const, value }))]) {
      const item = withAmount(title, amount);
      assert.deepEqual(short(item.name, item.quantity), [title, amount.unit, amount.value, true], `${title} ${JSON.stringify(amount)}`);
      assert.equal(itemKey(item.name), itemKey(title));
    }
  }
});

test('changing the unit keeps about the same amount, and the steps fit it', () => {
  assert.deepEqual(inUnit(of('עגבניות', 4), 'kilo'), { unit: 'kilo', value: 500 });
  assert.deepEqual(inUnit(of('קילו עגבניות'), 'piece'), { unit: 'piece', value: 8 });
  assert.deepEqual(inUnit(of('עגבניות שרי', 2), 'kilo'), { unit: 'kilo', value: 1000 });
  const ups = [250]; while (ups.length < 7) ups.push(step({ unit: 'kilo', value: ups.at(-1)! }, 1)!);
  assert.deepEqual(ups, [250, 500, 750, 1000, 1500, 2000, 2500]);
  const downs = [2500]; while (downs.length < 8) downs.push(step({ unit: 'kilo', value: downs.at(-1)! }, -1)!);
  assert.deepEqual(downs, [2500, 2000, 1500, 1000, 750, 500, 250, 100]);
  assert.equal(step({ unit: 'kilo', value: 100 }, -1), null);
  assert.equal(step({ unit: 'piece', value: 1 }, -1), null);
});

test('two rows of one thing are added in the unit of the first', () => {
  const add = (a: [string, number], b: [string, number]) => together({ name: a[0], quantity: a[1] }, { name: b[0], quantity: b[1] });
  assert.deepEqual(add(['חלב', 1], ['חלב', 2]), { name: 'חלב', quantity: 3 });
  assert.deepEqual(add(['עגבניות', 3], ['עגבניות', 2]), { name: 'עגבניות', quantity: 5 });
  assert.deepEqual(add(['עגבניות', 1], ['עגבניות', 3]), { name: 'עגבניות', quantity: 3 });
  assert.deepEqual(add(['2 קילו עגבניות', 1], ['עגבניות', 4]), { name: '2.5 קילו עגבניות', quantity: 1 });
  assert.equal(comparableAmount({ name: '1.3 קילו עגבניות', quantity: 1 }), 10);
});

test('a new name keeps the amount', () => {
  assert.deepEqual(renamed({ name: '2 קילו עגבניות', quantity: 1 }, 'מלפפונים'), { name: '2 קילו מלפפונים', quantity: 1 });
  assert.deepEqual(renamed({ name: 'עגבניות', quantity: 3 }, 'מלפפונים'), { name: 'מלפפונים' });
  assert.deepEqual(renamed({ name: 'עגבניות', quantity: 3 }, 'קילו מלפפונים'), { name: 'קילו מלפפונים', quantity: 1 });
  assert.deepEqual(renamed({ name: 'תפוזים', quantity: 1 }, 'תפוחים'), { name: 'תפוחים' });
  assert.deepEqual(renamed({ name: 'חלב', quantity: 2 }, 'חלב 3%'), { name: 'חלב 3%' });
});

describe('at the till', () => {
  const quantity = (...input: Parameters<typeof till>) => till(...input).lines[0]!.quantity;
  test('pieces and boxes of what is sold by weight are kilograms', () => {
    assert.equal(quantity('מלפפון', 3, {}), 0.33);
    assert.equal(quantity('תפוזים', 1, {}), 1);
    assert.equal(quantity('קופסת עגבניות שרי', 1, {}), 0.5);
    assert.equal(quantity('2 קילו עגבניות', 1, {}), 2);
    assert.deepEqual(till('מלפפון', 3, {}).estimated, ['a']);
    assert.deepEqual(till('2 קילו עגבניות', 1, {}).estimated, []);
    assert.deepEqual(till('חזה עוף', 2, {}).weightAssumed, ['a']);
    assert.deepEqual(till('חזה עוף', 2, {}).estimated, []);
  });
  test('what comes in packs is packs', () => {
    const bag = { byWeight: false, label: 'גזר ארוז 1 ק״ג' };
    assert.equal(quantity('גזר', 1, bag), 1);
    assert.equal(quantity('גזר', 5, bag), 1);
    assert.equal(quantity('גזר', 14, bag), 2);
    assert.equal(quantity('3 קילו גזר', 1, bag), 3);
    assert.equal(quantity('עגבניות שרי', 2, { byWeight: false, label: 'עגבניות שרי 250 גרם' }), 2);
    assert.equal(quantity('אננס', 1, { byWeight: false, label: 'אננס 560 גרם' }), 1);
    assert.equal(quantity('חסה', 2, { byWeight: false, label: 'חסה ערבית' }), 2);
    assert.deepEqual(till('גזר', 5, bag).estimated, []);
  });
  test('one choice holds for every amount', () => {
    const matches = [{ name: keyFor('גזר', false), choice: choice({ byWeight: false }), at: 1 }];
    for (const name of ['2 קילו גזר', '1 גזר', 'גזר']) assert.equal(findMatch(matches, name), matches[0], name);
  });
});

test('a box from the shop is offered before the same thing by weight', () => {
  const found = (more: Partial<Found>): Found => ({
    barcode: null, codes: { a: ['1'] }, name: 'עגבניות שרי', manufacturer: '', quantity: null, unit: '', weighted: true, chains: 1, branches: 9,
    price_from: 12, price_to: 14, ...more,
  });
  const boxed = found({ barcode: '7290000000008', codes: null, name: 'עגבניות שרי 500 גרם', weighted: false, chains: 2, branches: 4 });
  const first = (all: Found[]) => optionsFor('קופסת עגבניות שרי', 'produce', all).options[0]!.choice;
  assert.equal(first([found({}), boxed]).byWeight, false);
  assert.equal(first([found({})]).byWeight, true);
});
