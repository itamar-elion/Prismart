import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addItem, EMPTY, view } from '../src/list/list.ts';
import type { Change, ListState, Snapshot } from '../src/list/list.ts';
import { openList } from '../src/list/store.ts';

const add = (id: string, name = id) => (state: ListState) =>
  addItem(state, id, Date.now(), { name, quantity: 1, category: 'other' });

/** A phone's storage, and a server that can be out of reach or lose its answers. */
function world() {
  const disk: { text: string | null } = { text: null };
  const server = { list: { items: [], places: [], matches: [] } as Snapshot, mode: 'up' as 'up' | 'down' | 'mute', calls: 0 };
  const send = async (changes: Change[]) => {
    server.calls++;
    await null;
    if (server.mode === 'down') throw new Error('no reception');
    server.list = view({ ...server.list, queue: changes });
    if (server.mode === 'mute') throw new Error('the answer was lost');
    return server.list;
  };
  const open = (options: Partial<Parameters<typeof openList>[0]> = {}) => openList({
    load: async () => disk.text, save: async (text) => { disk.text = text; }, send, retryMs: 5, ...options,
  });
  return { disk, server, open };
}

async function until(done: () => boolean) {
  for (let i = 0; i < 200 && !done(); i++) await new Promise((resolve) => setTimeout(resolve, 5));
  assert.ok(done());
}

test('added without reception, kept over a restart, sent once when it returns', async () => {
  const { disk, server, open } = world();
  server.mode = 'down';
  const before = open();
  await before.ready;
  before.change(add('a'));
  assert.equal(view(before.get().state).items.length, 1);
  await until(() => before.get().status === 'waiting');
  await before.saved();
  before.close();

  const after = open();
  await after.ready;
  assert.equal(view(after.get().state).items.length, 1);
  server.mode = 'up';
  await until(() => after.get().status === 'saved' && after.get().state.queue.length === 0);
  assert.equal(server.list.items.length, 1);
  await after.saved();
  assert.equal(JSON.parse(disk.text!).queue.length, 0);
  after.close();
});

test('an answer that got lost does not add twice', async () => {
  const { server, open } = world();
  const list = open();
  await list.ready;
  server.mode = 'mute';
  list.change(add('a'));
  await until(() => server.list.items.length === 1 && list.get().status === 'waiting');
  server.mode = 'up';
  await until(() => list.get().status === 'saved');
  assert.equal(server.list.items.length, 1);
  assert.equal(view(list.get().state).items.length, 1);
  list.close();
});

test('quick changes are all sent, never two sendings at once', async () => {
  let running = 0;
  const { server, open } = world();
  const list = open({
    send: async (changes) => {
      assert.equal(++running, 1);
      await new Promise((resolve) => setTimeout(resolve, 2));
      server.list = view({ ...server.list, queue: changes });
      running--;
      return server.list;
    },
  });
  await list.ready;
  for (const id of ['a', 'b', 'c']) list.change(add(id));
  await until(() => list.get().state.queue.length === 0);
  assert.deepEqual(server.list.items.map((item) => item.id), ['a', 'b', 'c']);
  list.close();
});

test('someone who left the household stops trying and keeps what was not sent', async () => {
  const { open } = world();
  let calls = 0;
  const list = open({ send: async () => { calls++; throw new Error('not_a_member'); }, isDenied: () => true });
  await list.ready;
  list.change(add('a'));
  await until(() => calls === 2);
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(calls, 2);
  assert.equal(list.get().status, 'denied');
  assert.equal(list.get().state.queue.length, 1);
});

test('without a server the list is kept on the phone, and nothing waits', async () => {
  const { disk, open } = world();
  const list = open({ send: null });
  await list.ready;
  list.change(add('a'));
  await list.saved();
  assert.deepEqual(list.get().state.queue, []);
  assert.equal(list.get().status, 'saved');
  const again = open({ send: null });
  await again.ready;
  assert.equal(view(again.get().state).items.length, 1);
  assert.notEqual(disk.text, JSON.stringify(EMPTY));
});
