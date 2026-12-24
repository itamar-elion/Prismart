import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Found } from '@prismart/match';
import { addItem, buy, EMPTY, setMatch, setPlace, view } from '../src/list/list.ts';
import type { ListState } from '../src/list/list.ts';
import { openProducts, toMatch } from '../src/match/products.ts';
import { optionText } from '../src/match/text.ts';

const milk: Found = {
  barcode: '1', codes: null, name: 'חלב תנובה 3% 1 ליטר', manufacturer: 'תנובה', quantity: 1, unit: 'ליטר', weighted: false,
  chains: 3, branches: 5, price_from: 6.4, price_to: 7.1,
};
const add = (state: ListState, id: string, name: string, category: string, at: number) => addItem(state, id, at, { name, quantity: 1, category });
const asked = (state: ListState) => toMatch(view(state)).map(({ id }) => id);

test('asks once about a name, the newest first, and never after an answer', () => {
  let state = add(EMPTY, 'a', 'חלב', 'dairy', 1);
  state = add(state, 'b', 'אורז', 'pantry', 2);
  state = add(state, 'c', '2 חלב', 'dairy', 3);
  assert.deepEqual(asked(state), ['c', 'b']);
  state = setMatch(state, 'אורז', null, 4);
  assert.deepEqual(asked(state), ['c'], '"not now" is an answer');
  state = setMatch(state, 'חלב', { label: 'x', anyBrand: false, byWeight: false, barcodes: ['1'], chainCodes: {} }, 5);
  assert.deepEqual(asked(state), []);
});

test('does not ask about what is bought in a shop, may yet be, was bought, or has no words', () => {
  let state = add(EMPTY, 'a', 'עגבניות', 'produce', 1);
  assert.deepEqual(asked(state), [], 'where produce is bought was not answered yet');
  assert.deepEqual(asked(setPlace(state, 'produce', 'הירקן', 2)), []);
  assert.deepEqual(asked(setPlace(state, 'produce', null, 2)), ['a']);
  state = add(EMPTY, 'b', '🍕', 'other', 1);
  assert.deepEqual(asked(state), []);
  state = add(EMPTY, 'c', 'חלב', 'dairy', 1);
  assert.deepEqual(asked(buy(state, view(state).items[0]!, 2)), []);
});

test('an answer is remembered and a failure is tried again', async () => {
  let calls = 0;
  let up = false;
  const products = openProducts(async () => {
    calls++;
    if (!up) throw new Error('no reception');
    return [milk];
  });
  const item = { name: 'חלב', category: 'dairy' };
  await assert.rejects(products.optionsFor(item));
  up = true;
  assert.equal((await products.optionsFor(item)).options.length, 1);
  await products.optionsFor({ ...item, name: ' חלב ' });
  assert.equal(calls, 2);
});

test('the small print says only what the name does not', async () => {
  const { options: [option] } = await openProducts(async () => [milk]).optionsFor({ name: 'חלב', category: 'dairy' });
  assert.deepEqual(optionText(option!), { details: '1 ליטר · ב־3 רשתות', price: '6.40 עד 7.10 ₪' });
  assert.equal(optionText({ ...option!, maker: 'טרה', priceTo: 6.4, chains: 1 }, 'כל מותג').details, 'חלב תנובה 3% 1 ליטר · טרה · 1 ליטר · ברשת אחת');
  assert.equal(optionText({ ...option!, priceTo: 6.4, choice: { ...option!.choice, byWeight: true } }).price, '6.40 ₪ לק״ג');
});
