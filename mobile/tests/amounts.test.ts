import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Choice } from '@prismart/match';
import { itemText, shownItem, written } from '../src/list/amounts.ts';
import { doubled, join, larger, unjoin } from '../src/list/doubles.ts';
import { addItem, EMPTY, view } from '../src/list/list.ts';
import { DAY, suggest } from '../src/runout/suggest.ts';

const byWeight: Choice = { label: 'x', anyBrand: true, byWeight: true, barcodes: ['1'], chainCodes: {} };
const shown = (name: string, quantity = 1, choice?: Choice) => { const { title, amount, note } = shownItem({ name, quantity }, choice); return [title, amount, note]; };
const buy = (name: string, day: number, quantity = 1) => ({ id: `${name}${day}`, name, quantity, category: 'produce', at: day * DAY });

test('a row says what to take, and about what it weighs', () => {
  assert.deepEqual(shown('מלפפון', 3), ['מלפפון', '3 יח׳', 'בערך 350 גרם']);
  assert.deepEqual(shown('תפוזים'), ['תפוזים', '', 'כמות רגילה: 4 יח׳, בערך 1 ק״ג']);
  assert.deepEqual(shown('קופסת עגבניות שרי'), ['עגבניות שרי', 'קופסה', '']);
  assert.deepEqual(shown('עגבניות שרי', 2, byWeight), ['עגבניות שרי', '2 קופסאות', 'בערך 1 ק״ג']);
  assert.deepEqual(shown('2 קילו עגבניות'), ['עגבניות', '2 ק״ג', '']);
  assert.deepEqual(shown('חזה עוף', 1, byWeight), ['חזה עוף', '1 ק״ג', '']);
  assert.deepEqual(shown('חלב', 2), ['חלב', '×2', '']);
  assert.deepEqual(shown('חלב'), ['חלב', '', '']);
  assert.deepEqual(shown('גזר', 1, { ...byWeight, byWeight: false }), ['גזר', '', '']);
  assert.equal(itemText({ name: '500 גרם קמח', quantity: 1 }), '500 גרם קמח');
});

test('what is written becomes an item', () => {
  assert.deepEqual(written('3 מלפפונים'), { name: 'מלפפונים', quantity: 3 });
  assert.deepEqual(written('1 בצל'), { name: '1 בצל', quantity: 1 });
  assert.deepEqual(written('1 חלב'), { name: 'חלב', quantity: 1 });
  assert.deepEqual(written('2 קילו עגבניות'), { name: '2 קילו עגבניות', quantity: 1 });
});

test('a product that was last bought by weight is by weight again, until it is counted', () => {
  const past = [buy('עגבניות', 1, 4), buy('1.5 קילו עגבניות', 5)];
  assert.deepEqual(written('עגבניות', past), { name: '1.5 קילו עגבניות', quantity: 1 });
  assert.deepEqual(written('3 עגבניות', past), { name: 'עגבניות', quantity: 3 });
  assert.deepEqual(written('עגבניות', [...past, buy('עגבניות', 9, 6)]), { name: 'עגבניות', quantity: 1 });
  assert.deepEqual(written('מלפפונים', past), { name: 'מלפפונים', quantity: 1 });
});

test('one thing counted by one phone and weighed by another joins into the larger, and comes back', () => {
  const add = (state: typeof EMPTY, id: string, at: number, name: string, quantity: number) => addItem(state, id, at, { name, quantity, category: 'produce' });
  const two = add(add(EMPTY, 'a', 1, 'עגבניות', 4), 'b', 2, '2 קילו עגבניות', 1);
  const rows = doubled(view(two).items)!;
  assert.deepEqual(larger(rows), { name: '2 קילו עגבניות', quantity: 1 });
  const one = join(two, rows, 10);
  assert.deepEqual(view(one).items.map(({ id, name, quantity }) => [id, name, quantity]), [['a', '2 קילו עגבניות', 1]]);
  assert.deepEqual(view(unjoin(one, rows, 10)).items.map(({ name, quantity }) => [name, quantity]), [['עגבניות', 4], ['2 קילו עגבניות', 1]]);
  const said = add(add(EMPTY, 'a', 1, 'עגבניות', 1), 'b', 2, 'עגבניות', 3);
  assert.equal(larger(doubled(view(said).items)!).quantity, 3, 'what was written, and not the usual eight');
});

test('counted and weighed purchases are one habit', () => {
  const purchases = [0, 7, 14, 21, 28].map((day, i) => (i % 2 ? buy('קילו עגבניות', day) : buy('עגבניות', day, 8)));
  const found = suggest({ purchases, now: 35 * DAY });
  assert.deepEqual(found.map(({ name, quantity }) => [name, quantity]), [['עגבניות', 8]]);
});
