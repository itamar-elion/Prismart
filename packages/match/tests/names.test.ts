import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findMatch, isSearchable, itemKey, keyFor, plain, readName, termsOf } from '../src/index.ts';
import type { Choice } from '../src/index.ts';

const same = (a: string, b: string) => assert.equal(itemKey(a), itemKey(b), `${a} = ${b}`);
const differ = (a: string, b: string) => assert.notEqual(itemKey(a), itemKey(b), `${a} ≠ ${b}`);

test('spelling marks, final letters and the side of the percent sign do not matter', () => {
  assert.equal(plain("קוטג׳ %5 גִּבּוֹרִים"), 'קוטג 5% גבורימ');
  assert.equal(plain('חלב 3 % 1ל\''), 'חלב 3% 1 ל');
  assert.equal(plain('  ,. - '), '');
  same("קוטג'", 'קוטג');
  same('מי״ם', 'מים');
  same('גבינה 5%', 'גבינה %5');
});

test('one and many are the same shopping, and so is "the"', () => {
  same('מלפפון', 'מלפפונים');
  same('עגבניה', 'העגבניות');
  same('עגבנייה', 'עגבניות');
  same('ביצה', 'ביצים');
  same('תפוד', 'תפוחי אדמה');
  same('תפו"א', 'תפוח אדמה');
});

test('words that only look alike stay apart', () => {
  differ('תפוח', 'תפוח אדמה');
  differ('הודו', 'ודו');
  differ('המבורגר', 'מבורגר');
  differ('חלב', 'חלבה');
  differ('חלב', 'חלב סויה');
  differ('תה', 'תות');
  differ('מים', 'מי פה');
  differ('עגבניות', 'עגבניות שרי');
  differ('פלפל', 'פלפל שחור');
});

test('how many is not part of the name, and a size is', () => {
  for (const name of ['2 חלב', 'חלב x2', 'שני חלב', 'חבילת חלב']) same(name, 'חלב');
  same('2 חבילות של פסטה', 'פסטה');
  same('ליטר חלב', 'חלב 1 ליטר');
  differ('חלב', 'חלב 2 ליטר');
  assert.deepEqual(readName('חצי קילו עגבניות'), { words: ['עגבניות'], count: null, size: { amount: 500, of: 'g' }, packs: false });
  assert.deepEqual(readName('קילו וחצי של בצל'), { words: ['בצל'], count: null, size: { amount: 1500, of: 'g' }, packs: false });
  assert.deepEqual(readName('3 פיתות'), { words: ['פיתות'], count: 3, size: null, packs: false });
  assert.deepEqual(readName('6 חבילות של פיתות'), { words: ['פיתות'], count: 6, size: null, packs: true });
  assert.deepEqual(readName('7 אפ').words, ['7', 'אפ']);
  assert.deepEqual(readName('חלב 3%').words, ['חלב', '3%']);
});

test('names without words are compared as they were written', () => {
  differ('🍕', '🍎');
  differ('🍕 2', '🍎 2');
  differ('молоко 2', 'хлеб 2');
  differ('?', '!');
  same(' 🍕 ', '🍕');
  for (const name of ['🍕', '2', '', '?', 'хлеб']) assert.ok(!isSearchable(name), name);
  for (const name of ['חלב', 'Cola', '7 אפ', 'קפה ☕'.slice(0, 3), "קוטג׳ – 5%"]) assert.ok(isSearchable(name), name);
});

test('what is sold by weight keeps one choice for every weight', () => {
  const choice: Choice = { label: 'עגבניה', anyBrand: true, byWeight: true, barcodes: [], chainCodes: { c1: ['7'] } };
  const matches = [{ name: keyFor('חצי קילו עגבניות', true), choice, at: 1 }];
  for (const name of ['עגבניה', 'קילו עגבניות', '300 גרם עגבניות']) assert.equal(findMatch(matches, name), matches[0], name);
  assert.equal(findMatch(matches, 'עגבניות שרי'), undefined);
  // A litre and a half is another bottle, so there the size stays.
  const bottle = [{ name: keyFor('קולה 1.5 ליטר', false), choice: { ...choice, byWeight: false }, at: 1 }];
  assert.equal(findMatch(bottle, 'קולה'), undefined);
  assert.equal(findMatch(bottle, 'קולה ליטר וחצי'), bottle[0]);
});

test('a search looks for every form of a word, and a known phrase in the chains\' own words', () => {
  assert.deepEqual(termsOf(['מלפפונימ', 'חמוצ'].slice(0, 1)), [['מלפפונימ', 'מלפפונ']]);
  assert.ok(termsOf(['סבונ', 'כלימ'])[0]!.includes('נוזל כלימ'));
  assert.ok(termsOf(['גלידה'])[0]!.includes('גלידת'));
  assert.equal(termsOf('א ב ג ד ה ו ז ח ט י'.split(' ')).length, 8);
});
