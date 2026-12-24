import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';
import { guessCategory } from '../../../mobile/src/list/categories.ts';
import { openDatabase } from '../../../mobile/tests/database.ts';
import { optionsFor, plain, readName, termsOf } from '../src/index.ts';
import type { Found, Option } from '../src/index.ts';
import { LATER, meant, rows } from './catalogue.ts';
import { loadCatalogue } from './load.ts';

let on: Awaited<ReturnType<typeof openDatabase>>;
let me: string;
before(async () => {
  on = await openDatabase();
  await loadCatalogue(on.db);
  me = await on.person();
});
const search = (name: string, user: string | null = me) =>
  on.as<Found>(user, 'select * from search_products($1)', [JSON.stringify(termsOf(readName(name).words))]);
const isMeant = (word: string, { choice }: Option) => [
  ...choice.barcodes, ...Object.entries(choice.chainCodes).flatMap(([chain, codes]) => codes.map((code) => `${chain}:${code}`)),
].some((id) => meant.get(word)!.has(id));

test('the database and the phone read names the same way', async () => {
  const odd = ["קוטג'5%250גר", '%3 חלב', 'חלב 3 % 1.5ל', 'ABC.12.5 x', '6*1.5 ליטר', 'צ׳יפס״א', 'מים 100%2', '50%%', '.5 ק"ג', 'שָׁלוֹם', 'עגבנייה וווי', '٣ קפה', 'É é'];
  const names = [...new Set([...rows.map((row) => row.name), ...odd])];
  const { rows: found } = await on.db.query<{ name: string; plain: string }>(
    'select name, public.plain_words(name) as plain from jsonb_array_elements_text($1) as name', [JSON.stringify(names)]);
  for (const row of found) assert.equal(row.plain, plain(row.name), row.name);
});

test('common words bring the right product among the first four', async () => {
  const missed: string[] = [];
  let first = 0;
  for (const word of meant.keys()) {
    const { options } = optionsFor(word, guessCategory(word), await search(word));
    assert.ok(options.length <= 4);
    if (!options.some((option) => isMeant(word, option))) missed.push(word);
    if (options[0] && isMeant(word, options[0])) first++;
  }
  assert.ok(meant.size >= 70 && LATER.every((word) => meant.has(word)));
  assert.deepEqual(missed, []);
  assert.ok(first >= meant.size - 3, `${first} of ${meant.size} came first`);
});

describe('search_products', () => {
  test('one row for a barcode over all the chains, with its prices', async () => {
    const milk = (await search('חלב')).filter(({ barcode }) => barcode === rows[0]!.barcode);
    assert.equal(milk.length, 1);
    const prices = rows.filter(({ barcode }) => barcode === rows[0]!.barcode).map(({ price }) => price);
    assert.deepEqual([milk[0]!.chains, milk[0]!.branches, Number(milk[0]!.price_from), Number(milk[0]!.price_to), milk[0]!.manufacturer],
      [8, 16, Math.min(...prices), Math.max(...prices), 'תנובה']);
  });
  test('chain codes come with their chains and without a barcode', async () => {
    const own = (await search("קוטג'")).filter(({ barcode }) => barcode === null);
    assert.deepEqual(own.map(({ codes }) => codes), [{ c1: ['90003'] }]);
  });
  test('what no branch sells is not offered', async () => {
    await on.db.query(`insert into products (chain, code, barcode, name, manufacturer, unit, weighted) values ('c0', 'gone', '123', 'מוצרנעלם', '', '', false)`);
    assert.deepEqual(await search('מוצרנעלם'), []);
  });
  test('a mistyped word finds what is close to it', async () => {
    assert.ok((await search('קורנפלאקס')).some(({ name }) => name.includes('קורנפלקס')));
  });
  test('a part of a word is not the word', async () => {
    assert.ok((await search('תה')).every(({ name }) => ` ${plain(name)} `.includes(' תה ')));
  });
  test('nonsense finds nothing and breaks nothing', async () => {
    for (const terms of ['[]', '{}', '7', 'null', '[[]]', '[7]', '[["%"]]', '[["_"]]', '[[null]]', '[[["x"]]]', `[["'; drop table products; --"]]`, '[["%%s %1$s"]]',
      JSON.stringify(Array(9).fill(['חלב'])), JSON.stringify([['א'.repeat(5000)]])]) {
      assert.deepEqual(await on.as(me, 'select * from search_products($1)', [terms]), [], terms.slice(0, 40));
    }
    assert.ok((await search('חלב')).length > 0);
  });
  test('only people who signed in may search', async () => {
    await assert.rejects(search('חלב', null), /permission denied/);
    await assert.rejects(on.db.query(`select * from search_products('[["חלב"]]')`), /not_signed_in/);
  });
  test('reading the same prices again rewrites nothing', async () => {
    const versions = () => on.db.query('select chain, code, xmin::text from products order by 1, 2').then((result) => result.rows);
    const earlier = await versions();
    await loadCatalogue(on.db);
    assert.deepEqual(await versions(), earlier);
  });
});
