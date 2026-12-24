import assert from 'node:assert/strict';
import { test } from 'node:test';
import { splitItems } from '../src/list/quantity.ts';
import { usual } from '../src/list/usual.ts';

const buy = (name: string, at: number, category = 'dairy') => ({ id: `${name}${at}`, name, quantity: 1, category, at });
const names = (found: { name: string }[]) => found.map(({ name }) => name);
const past = [buy('חלב', 1), buy('חלב', 5), buy('חלב', 9), buy('לחם מלא', 2, 'bread'), buy('לחם מלא', 6, 'bread'), buy('חלה', 7, 'bread')];

test('what is bought most comes first, and once is not a habit', () => {
  assert.deepEqual(names(usual(past, [])), ['חלב', 'לחם מלא']);
  assert.equal(usual(past, [])[1]!.category, 'bread');
});

test('typing finds what was bought before by the start of any word', () => {
  assert.deepEqual(names(usual(past, [], 'חל')), ['חלב', 'חלה']);
  assert.deepEqual(names(usual(past, [], 'מל')), ['לחם מלא']);
  assert.deepEqual(names(usual(past, [], 'חלב')), [], 'a name already written in full is not offered');
  assert.deepEqual(names(usual(past, [], 'ב')), []);
});

test('what is on the list is not offered, and what was just bought only to whoever types it', () => {
  assert.deepEqual(names(usual(past, [{ name: 'חלב', bought: null }], 'חל')), ['חלה']);
  assert.deepEqual(names(usual(past, [{ name: 'חלב', bought: 9 }])), ['לחם מלא']);
  assert.deepEqual(names(usual(past, [{ name: 'חלב', bought: 9 }], 'חל')), ['חלב', 'חלה']);
});

test('one product under two spellings counts once, with its latest name', () => {
  assert.deepEqual(names(usual([buy('מלפפון', 1), buy('מלפפונים', 2)], [])), ['מלפפונים']);
});

test('commas separate items, but not inside a number', () => {
  assert.deepEqual(splitItems('חלב, 2 ביצים,לחם'), ['חלב', '2 ביצים', 'לחם']);
  assert.deepEqual(splitItems('קוטג 1,5 קילו'), ['קוטג 1,5 קילו']);
  assert.deepEqual(splitItems('חלב 3%, לחם,'), ['חלב 3%', 'לחם']);
  assert.deepEqual(splitItems(' , '), []);
});
