// Names as the chains really write them, copied from the price files of 2026-12-24.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cleanName, makerOf } from '../src/kinds.ts';
import { optionsFor, plain, readName, termsOf } from '../src/index.ts';
import type { Found } from '../src/index.ts';
import { showSize, sizeOf } from '../src/size.ts';

let code = 7290000000000;
const product = (name: string, more: Partial<Found> = {}): Found => ({
  barcode: String(code++), codes: null, name, manufacturer: '', quantity: null, unit: '', weighted: false, chains: 5, branches: 9,
  price_from: 5, price_to: 6, ...more,
});
const size = (name: string, quantity: number | null, unit: string) => showSize(sizeOf({ name, quantity, unit }));

test('a maker the file does not know is not shown', () => {
  for (const nobody of ['לא ידוע', 'Unknown', ',', '---', 'כללי', 'משתנה', '', 'המלצת קופאית יולי 2017']) assert.equal(makerOf(nobody), '', nobody);
  assert.equal(makerOf(' תנובה בע"מ '), 'תנובה בע"מ');
});

test('a product is shown once when only one of its files names the maker', () => {
  const milk = (manufacturer: string) => product('חלב 3% בקרטון 2 ליטר', { manufacturer });
  const shown = (...makers: string[]) => optionsFor('חלב', 'dairy', makers.map(milk)).options.length;
  assert.equal(shown('לא ידוע', ',', 'תנובה'), 1);
  assert.equal(shown('תנובה', 'טרה'), 2);
});

test('a name that was cut does not give a wrong size', () => {
  assert.equal(size('נייר טואלט מולט 30 ג', 30, 'יחידות'), '30 יחידות');
  assert.equal(size('מגבוני טיטולים 120 ל', 1, 'יחידה'), '');
  assert.equal(size('אקונומיקה זאוול 1 ל', 1, 'ליטר'), '1 ליטר');
});

test('a size that cannot be is no size', () => {
  assert.equal(size('גלידות נסטלה', 1, 'גרם'), '');
  assert.equal(size('מים מינרלים עין גדי', 4.5, 'מ"ל'), '');
  assert.equal(size('נייר אפיה 50 יח 37*4', null, ''), '50 יחידות');
  assert.equal(size('מים 6*1.5 ליטר', null, ''), '9 ליטר');
});

test('chickpeas and the spread are not one thing of any brand', () => {
  const { options, anyBrand } = optionsFor('חומוס', 'deli', [product('חומוס 500 ג סוגת'), product('חומוס צבר 400 גרם')]);
  assert.equal(options.length, 2);
  assert.equal(anyBrand, null);
});

test('salt before citric acid, and a lemon before the soap', () => {
  const first = (name: string, category: string, found: Found[]) => optionsFor(name, category, found).options.map((o) => o.name);
  assert.equal(first('מלח', 'pantry', [product('מלח לימון'), product('מלח ים דק 500 גרם')])[0], 'מלח ים דק 500 גרם');
  const lemon = product('לימון', { barcode: null, codes: { a: ['1'] }, weighted: true });
  assert.deepEqual(first('לימון', 'produce', [product('פיירי לימון 900 מ"ל'), lemon]), ['לימון']);
});

test('words people use find what the chains call something else', () => {
  const finds = (name: string, product: string) => termsOf(readName(name).words).every((ways) => ways.some((way) => ` ${plain(product)} `.includes(` ${way} `)));
  for (const [name, sold] of [['חלב סויה', 'משקה סויה לל"ס אלפרו 1 ל'], ['שוקולד למריחה', 'ממרח השחר 500 גרם'], ['מלפפון חמוץ', 'מלפפון במלח 7-9 בית'],
    ['נייר כסף', 'ניקול רדיד אלומיניום'], ['אוכל לחתולים', 'מזון לחתול 1.5ק"ג פרמיו']] as const) assert.ok(finds(name, sold), name);
});

test('"on sale" is not a part of the name', () => {
  assert.equal(cleanName('*מבצע* ריבת חלב 450'), 'ריבת חלב 450');
});
