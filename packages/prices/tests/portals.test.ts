import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CHAINS } from '../src/chains.ts';
import { Http } from '../src/http.ts';
import { NoBranchesFile, openPortal } from '../src/portals.ts';
import { readChain } from '../src/read.ts';

const chain = (key: string) => CHAINS.find((c) => c.key === key)!;
const none = async () => {};
const STORES = '<Store><StoreId>7</StoreId><StoreName>א</StoreName><City>3000</City></Store><Store><StoreId>8</StoreId><StoreName>ב</StoreName><City>3000</City></Store>';
const PRICES = '<Item><ItemCode>7290000000017</ItemCode><ItemName>קמח</ItemName><ItemPrice>5</ItemPrice></Item>';

/** Behaves like publishedprices.co.il: a cookie that changes on sign-in, a redirect, and a token on each page. */
function fakePublished(missing = '', stores = true, empty = false) {
  return async (url: string, init?: RequestInit): Promise<Response> => {
    const { pathname } = new URL(url);
    const cookie = new Headers(init?.headers).get('cookie');
    const form = new URLSearchParams(String(init?.body ?? ''));
    if (pathname === '/login') return new Response('<meta name="csrftoken" content="one">', { headers: { 'set-cookie': 'sid=a; Path=/' } });
    if (pathname === '/login/user') {
      assert.equal(cookie, 'sid=a');
      assert.equal(form.get('csrftoken'), 'one');
      return new Response(null, { status: 302, headers: { location: '/file', 'set-cookie': 'sid=b; Path=/' } });
    }
    assert.equal(cookie, 'sid=b');
    if (pathname === '/file') return new Response('<meta name="csrftoken" content="two">');
    if (pathname === '/file/json/dir') {
      assert.equal(form.get('csrftoken'), 'two');
      const names = [...(stores ? ['Stores1-000-20261224-0100.xml'] : []), 'PriceFull1-000-007-20261223-0100.gz', 'PriceFull1-000-007-20261224-0100.gz', 'PriceFull1-000-008-20261224-0100.gz'];
      return Response.json({ aaData: names.filter((n) => n.startsWith(form.get('sSearch')!)).map((name) => ({ name, size: empty && name.startsWith('Stores') ? 0 : 9 })) });
    }
    if (missing && pathname.includes(missing)) return new Response('gone', { status: 404 });
    if (pathname.includes('Stores')) return new Response(STORES);
    assert.ok(pathname.includes('20261224'), 'reads only the newest file');
    return new Response(PRICES);
  };
}

test('publishedprices: signs in, keeps the cookie and reads the newest files', async () => {
  const saved: string[] = [];
  const result = await readChain(chain('osherad'), {
    portal: openPortal(chain('osherad'), new Http(fakePublished(), none)),
    save: async (_, prices) => void saved.push(`${prices.branch.storeId}:${prices.items[0]!.price}`),
  });
  assert.deepEqual(result.failures, []);
  assert.deepEqual(saved, ['7:5', '8:5']);
});

test('one branch that fails does not stop the others', async () => {
  const saved: string[] = [];
  const result = await readChain(chain('osherad'), {
    portal: openPortal(chain('osherad'), new Http(fakePublished('-007-'), none)),
    save: async (_, prices) => void saved.push(prices.branch.storeId),
  });
  assert.deepEqual(saved, ['8']);
  assert.equal(result.failures[0]?.branch, '7');
});

test('carrefour: looks at earlier days for what today does not have yet', async () => {
  const http = new Http(async (url) => {
    const { pathname, searchParams } = new URL(url);
    if (pathname !== '/') return new Response(PRICES);
    const early = searchParams.get('date') === '20261231';
    return new Response(`const path = '${early ? '20261231' : '20270101'}'; [{"name":"${early ? 'PriceFull1-0002-20261231-0100.gz' : 'PriceFull1-0001-20270101-0010.gz'}"}]`);
  }, none);
  const files = await openPortal(chain('carrefour'), http).files('PriceFull', ['1', '2']);
  assert.deepEqual([...files].map(([id, f]) => [id, f.name]).sort(), [['1', 'PriceFull1-0001-20270101-0010.gz'], ['2', 'PriceFull1-0002-20261231-0100.gz']]);
});

test('a slow portal is tried again, a refusal is not', async () => {
  let calls = 0;
  const flaky = new Http(async () => new Response('', { status: ++calls < 3 ? 503 : 200 }), none);
  await flaky.get('https://example.com/');
  assert.equal(calls, 3);
  calls = 0;
  await assert.rejects(new Http(async () => { calls++; return new Response('', { status: 403 }); }, none).get('https://example.com/'), /403/);
  assert.equal(calls, 1);
});

test('without a list of branches, the remembered one is used', async () => {
  const saved: string[] = [];
  const portal = () => openPortal(chain('osherad'), new Http(fakePublished('', false), none));
  const save = async (_: unknown, prices: { branch: { storeId: string } }) => void saved.push(prices.branch.storeId);
  const lost = await readChain(chain('osherad'), { portal: portal(), known: [], save });
  assert.equal(lost.failures.length, 1);
  await readChain(chain('osherad'), { portal: portal(), known: [{ storeId: '7', name: 'א', address: '', city: '3000' }], save });
  assert.deepEqual(saved, ['7']);
});

test('an empty memory in the database does not hide the list kept in the code', async () => {
  const result = await readChain(chain('osherad'), { portal: openPortal(chain('osherad'), new Http(fakePublished('', false), none)), known: [], save: async () => {} });
  assert.match(result.failures[0]!.reason, /no branches file/);
});

test('a list of branches with nothing in it counts as no list', async () => {
  const portal = openPortal(chain('osherad'), new Http(fakePublished('', true, true), none));
  await assert.rejects(portal.branches(), NoBranchesFile);
});
