import assert from 'node:assert/strict';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { CHAINS } from '../src/chains.ts';
import { keptList, lookForList } from '../src/lists.ts';
import { NoBranchesFile, type Portal } from '../src/portals.ts';

const chain = CHAINS.find((c) => c.key === 'osherad')!;
const store = (id: string, city: string) => `<Store><StoreId>${id}</StoreId><StoreName>s${id}</StoreName><City>${city}</City></Store>`;
const portal = (xml?: string): Portal => ({
  async branches() {
    if (!xml) throw new NoBranchesFile('none');
    return { name: 'Stores1-000-20261225-0805.xml', read: async () => new TextEncoder().encode(xml) };
  },
  files: async () => new Map(),
});

test('a list is kept from the moment it is seen', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'lists-'));
  try {
    assert.equal(await lookForList(chain, portal(), folder), 'not listed');
    assert.match(await lookForList(chain, portal(store('5', '5000')), folder), /1 branches, none recognised/);
    assert.deepEqual(await keptList(chain, folder), [], 'a list without Jerusalem does not end the search');
    assert.match(await lookForList(chain, portal(store('5', '5000') + store('7', '3000')), folder), /^FOUND .* in Jerusalem: 7 s7$/);
    assert.deepEqual((await keptList(chain, folder)).map((b) => b.storeId), ['7']);
    assert.ok((await readdir(folder)).includes('Stores1-000-20261225-0805.xml'));
  } finally {
    await rm(folder, { recursive: true });
  }
});
