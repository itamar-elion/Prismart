import assert from 'node:assert/strict';
import { test } from 'node:test';
import { splitQuantity } from '../src/list/quantity.ts';

test('a count before the name becomes the quantity, a size does not', () => {
  assert.deepEqual(splitQuantity('2 מלפפונים'), { name: 'מלפפונים', quantity: 2 });
  assert.deepEqual(splitQuantity('12 ביצים L'), { name: 'ביצים L', quantity: 12 });
  assert.deepEqual(splitQuantity('2 לחם'), { name: 'לחם', quantity: 2 });
  for (const text of ['חלב 3%', '2 ליטר חלב', '500 גרם קמח', '1 ק"ג בשר', '2', '2 ', '7UP', '3% חלב', '0 קולה', '1.5 קולה']) {
    assert.deepEqual(splitQuantity(text), { name: text, quantity: null }, text);
  }
});

test('an amount after the name counts too, as the app itself writes it', () => {
  assert.deepEqual(splitQuantity('עגבניות ×2'), { name: 'עגבניות', quantity: 2 });
  assert.deepEqual(splitQuantity('אבוקדו x3'), { name: 'אבוקדו', quantity: 3 });
  assert.deepEqual(splitQuantity('אבוקדוX12 '), { name: 'אבוקדו', quantity: 12 });
  assert.deepEqual(splitQuantity('Cola * 6'), { name: 'Cola', quantity: 6 });
  assert.deepEqual(splitQuantity('חלב 3% x2'), { name: 'חלב 3%', quantity: 2 });
  for (const text of ['חלב 1.5 ליטר', '7 up', 'Max 2', 'יוגורט 4x2', 'x3', '×2', 'חלב x0', 'חלב x100']) {
    assert.deepEqual(splitQuantity(text), { name: text, quantity: null }, text);
  }
});
