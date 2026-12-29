import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { whereToShop } from '@prismart/basket';
import type { BranchOffer } from '@prismart/basket';
import { cleanName, kindWords } from '../src/kinds.ts';
import { itemKey, optionsFor, toLines } from '../src/index.ts';
import type { Choice, Found, Match } from '../src/index.ts';

let code = 7290000000000;
const product = (name: string, more: Partial<Found> = {}): Found => ({
  barcode: String(code++), codes: null, name, manufacturer: '', quantity: null, unit: '', weighted: false, chains: 5, branches: 9,
  price_from: 5, price_to: 6, ...more,
});
const ownCode = (name: string, codes: Found['codes'], more: Partial<Found> = {}) => product(name, { barcode: null, codes, chains: 1, branches: 2, ...more });
const names = (name: string, category: string, found: Found[]) => optionsFor(name, category, found).options.map((option) => option.name);

describe('what comes first', () => {
  test('the thing itself, before what only has it in its name', () => {
    const found = ['חלב סויה 1 ליטר', 'שמפו חלב 700 מ"ל', 'שוקולד חלב 100 גרם', 'חלב בטעם שוקולד 1 ליטר', 'חלב 3% 1 ליטר']
      .map((name) => product(name, { branches: name === 'חלב 3% 1 ליטר' ? 3 : 40 }));
    assert.equal(names('חלב', 'dairy', found)[0], 'חלב 3% 1 ליטר');
    assert.equal(names('חלב סויה', 'dairy', found)[0], 'חלב סויה 1 ליטר');
    assert.equal(names('שוקולד', 'snacks', found)[0], 'שוקולד חלב 100 גרם');
  });

  test('the size that was written', () => {
    const found = [product('קולה 1.5 ליטר', { branches: 50 }), product('קולה 330 מ"ל', { branches: 5 })];
    assert.equal(names('קולה 330 מ"ל', 'drinks', found)[0], 'קולה 330 מ"ל');
  });

  test('never more than four, and two that look the same are shown once', () => {
    const many = Array.from({ length: 9 }, (_, i) => product(`אורז סוג${i} 1 ק"ג`));
    assert.equal(names('אורז', 'pantry', many).length, 4);
    assert.equal(names('אורז', 'pantry', [product('אורז 1 ק"ג'), product('אורז 1 ק"ג')]).length, 1);
  });

  test('nothing found, or a name without words', () => {
    assert.deepEqual(optionsFor('חלב', 'dairy', []), { options: [], anyBrand: null });
    assert.deepEqual(optionsFor('', 'other', [product('חלב')]), { options: [], anyBrand: null });
  });
});

describe('what the chains sell under their own codes', () => {
  const found = [
    ownCode('עגבניה', { a: ['1'] }, { weighted: true, price_from: 5, price_to: 7 }),
    ownCode('עגבניות סוג א', { b: ['22'] }, { weighted: true, price_from: 4, price_to: 6 }),
    ownCode('עגבניות שרי', { a: ['3'] }, { weighted: true }),
    ownCode('עגבניה', { c: ['4'] }, { weighted: false }),
  ];
  test('loose produce is one choice for all the chains, by weight', () => {
    const [first] = optionsFor('עגבניות', 'produce', found).options;
    assert.deepEqual(first!.choice.chainCodes, { a: ['1'], b: ['22'] });
    assert.equal(first!.choice.byWeight, true);
    assert.deepEqual([first!.priceFrom, first!.priceTo, first!.chains], [4, 7, 2]);
  });
  test('a private label is offered only inside "any brand"', () => {
    const { options, anyBrand } = optionsFor('חלב', 'dairy', [
      product('חלב תנובה 3% 1 ליטר', { manufacturer: 'תנובה' }), ownCode('חלב 3% 1 ליטר המותג', { a: ['9'] }),
    ]);
    assert.deepEqual(options.map(({ choice }) => choice.anyBrand), [false]);
    assert.deepEqual(anyBrand!.choice.chainCodes, { a: ['9'] });
    assert.equal(anyBrand!.choice.label, 'חלב 3%, 1 ליטר, כל מותג');
  });
});

describe('"any brand" takes only what is the same', () => {
  const milk = product('חלב תנובה 3% 1 ליטר בקרטון', { manufacturer: 'תנובה', branches: 90 });
  const joins = (name: string, category: string, first: Found, other: Found) =>
    !!optionsFor(name, category, [first, other]).anyBrand?.choice.barcodes.includes(other.barcode!);

  test('another maker, whatever the packing', () => {
    assert.ok(joins('חלב', 'dairy', milk, product('חלב טרי טרה 3% 1 ל\' בבקבוק')));
    assert.ok(joins('נוזל כלים', 'cleaning', product('נוזל כלים פיירי 750 מ"ל'), product('סבון כלים פלמוליב 700 מ"ל')));
  });
  test('not another kind, another size, or one that does not say', () => {
    for (const other of ['חלב טרה 1% 1 ליטר', 'חלב טרה 3% 1.5 ליטר', 'חלב טרה 1 ליטר', 'חלב טרה 3%', 'חלב עיזים 3% 1 ליטר', 'חלב נטול לקטוז 3% 1 ליטר']) {
      assert.ok(!joins('חלב', 'dairy', milk, product(other)), other);
    }
    assert.ok(!joins('ביצים', 'dairy', product('ביצים L 12 יח'), product('ביצים M 12 יח')));
    assert.ok(!joins('חיתולים', 'baby', product('חיתולים האגיס מידה 4 44 יח'), product('חיתולים פמפרס מידה 3 46 יח')));
    assert.ok(!joins('מטרנה', 'baby', product('מטרנה שלב 1 700 גרם'), product('מטרנה שלב 2 700 גרם')));
    assert.ok(!joins('קולה', 'drinks', product('קוקה קולה 1.5 ליטר'), product('קוקה קולה זירו 1.5 ליטר')));
  });
  test('a maker whose name is the product does not hide what it is', () => {
    assert.deepEqual(kindWords(product('שמן זית כתית 750 מ"ל', { manufacturer: 'שמן' })), ['שמנ', 'זית', 'כתית']);
  });
});

test('a name to show has its marks in place', () => {
  assert.equal(cleanName('  חלב %3   1ליטר -'), 'חלב 3% 1 ליטר');
  assert.equal(cleanName('*קוטג\' 5%250 גרם'), "קוטג' 5% 250 גרם");
});

describe('the list as a basket', () => {
  const choice = (more: Partial<Choice>): Choice => ({ label: 'x', anyBrand: false, byWeight: false, barcodes: ['1'], chainCodes: {}, ...more });
  const match = (name: string, more: Partial<Choice> | null): Match => ({ name: itemKey(name), choice: more && choice(more), at: 1 });
  const matches = [
    match('חלב', { anyBrand: true, barcodes: ['1', '2'], chainCodes: { a: ['9'] } }), match('לחם', null),
    match('עגבניות', { byWeight: true, anyBrand: true, barcodes: [], chainCodes: { a: ['7'] } }), match('ביצים', { barcodes: ['5'], label: 'ביצים L 12 יחידות' }),
  ];
  const item = (id: string, name: string, quantity = 1, place: string | null = null) => ({ id, name, quantity, place });

  test('each item goes where it belongs', () => {
    assert.deepEqual(toLines([item('a', 'חלב', 2), item('b', 'לחם'), item('c', 'אורז'), item('d', 'חלב', 1, 'המעדנייה')], matches), {
      lines: [{ id: 'a', quantity: 2, barcodes: ['1', '2'], chainCodes: { a: ['9'] } }],
      fixedLines: [{ id: 'd', shop: 'המעדנייה' }], unmatched: ['b', 'c'], weightAssumed: [], estimated: [],
    });
  });
  test('amounts', () => {
    const { lines, weightAssumed, estimated } = toLines(
      [item('a', 'חצי קילו עגבניות', 3), item('b', 'עגבניות', 2), item('c', '3 חלב'), item('d', 'ביצים', 12), item('e', 'ביצים', 30), item('f', 'ביצים', 2)], matches);
    assert.deepEqual(lines.map(({ quantity }) => quantity), [1.5, 0.26, 3, 1, 3, 2]);
    assert.ok(lines[0]!.byWeight);
    assert.deepEqual(weightAssumed, []);
    assert.deepEqual(estimated, ['b'], 'two tomatoes, and not two kilograms');
  });
  test('what is counted by the piece and sold in packs', () => {
    const packs = (name: string, label: string, quantity = 1) =>
      toLines([item('a', name, quantity)], [match(name, { label })]).lines[0]!.quantity;
    const paper = 'נייר טואלט לילי 32 גלילים';
    assert.equal(packs('32 נייר טואלט', paper), 1);
    assert.equal(packs('נייר טואלט', paper, 32), 1);
    assert.equal(packs('נייר טואלט', paper, 40), 2);
    assert.equal(packs('40 חיתולים', 'חיתולים האגיס מידה 4 44 יח'), 1);
    assert.equal(packs('10 פיתות', 'פיתות 10 יחידות'), 1);
    // Names as two chains write them: without the word, and cut in the middle of it.
    assert.equal(packs('נייר טואלט', 'נייר טואלט לילי לבן 32', 64), 2);
    assert.equal(packs('נייר טואלט', 'נייר טואלט מולט 30 ג', 60), 2);
    assert.equal(packs('נייר טואלט', 'נייר טואלט מולטי', 32), 1, 'nobody buys 32 packs, even when the name does not say how many are in one');
  });
  test('a small number, or one that says so, counts packs', () => {
    const packs = (name: string, label: string, quantity = 1) =>
      toLines([item('a', name, quantity)], [match(name, { label })]).lines[0]!.quantity;
    const paper = 'נייר טואלט לילי 32 גלילים';
    assert.equal(packs('3 נייר טואלט', paper), 3);
    assert.equal(packs('6 חבילות נייר טואלט', paper), 6);
    assert.equal(packs('נייר טואלט 32 גלילים', paper, 6), 6);
    assert.equal(packs('12 מגבונים', 'מגבונים האגיס 56 יחידות'), 12, 'nobody counts single wipes');
    assert.equal(packs('8 במבה', 'במבה 80 גרם'), 8);
  });
  test('the basket is priced with them', () => {
    const sold = (code: string, price: number, more = {}) =>
      ({ code, barcode: code, name: '', manufacturer: '', quantity: null, unit: '', weighted: false, price, ...more });
    const branches: BranchOffer[] = [
      { id: 'a:1', chain: 'a', promos: [], items: [sold('1', 7), sold('9', 5, { barcode: null }), sold('7', 6, { barcode: null, weighted: true })] },
      { id: 'b:1', chain: 'b', promos: [], items: [sold('2', 6)] },
    ];
    const { lines, fixedLines } = toLines([item('a', 'חלב', 2), item('b', 'חצי קילו עגבניות')], matches);
    const { single } = whereToShop({ lines, fixedLines, branches, household: { clubs: [], benefits: [] }, threshold: 1000, now: '2026-01-01T10:00' });
    assert.equal(single!.branchId, 'a:1');
    assert.equal(single!.finalTotal, 1300);
  });
});
