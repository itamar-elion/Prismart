import assert from 'node:assert/strict';
import { test } from 'node:test';
import { doubled, join, unjoin } from '../src/list/doubles.ts';
import { addItem, buy, EMPTY, view } from '../src/list/list.ts';
import type { ListState } from '../src/list/list.ts';

const coffee = { name: 'קפה', quantity: 1, category: 'pantry' };
const rows = (state: ListState) => view(state).items.map(({ id, quantity }) => [id, quantity]).sort();
const two = addItem(addItem(EMPTY, 'b', 1, coffee), 'a', 2, { ...coffee, quantity: 3 });

test('one product written twice is found, whichever phone looks', () => {
  assert.deepEqual(doubled(view(two).items)!.map(({ id }) => id), ['b', 'a']);
  assert.deepEqual(doubled(view(two).items.reverse())!.map(({ id }) => id), ['b', 'a']);
  assert.equal(doubled(view(addItem(EMPTY, 'a', 1, coffee)).items), null);
});

test('what was already bought is not a double', () => {
  assert.equal(doubled(view(buy(two, view(two).items[0]!, 5)).items), null);
});

test('joining keeps the first row with the larger amount, and can be undone', () => {
  const both = doubled(view(two).items)!;
  const one = join(two, both, 10);
  assert.deepEqual(rows(one), [['b', 3]]);
  assert.deepEqual(rows(unjoin(one, both, 10)), [['a', 3], ['b', 1]], 'even within the same millisecond');
});

test('two phones that join at once still leave one row', () => {
  const both = doubled(view(two).items)!;
  assert.deepEqual(rows(join(join(two, both, 10), both, 11)), [['b', 3]]);
});
