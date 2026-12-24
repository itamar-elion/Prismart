import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { addItem, buy, EMPTY, keepHere as keepList, removeItems, unbuy, view } from '../src/list/list.ts';
import type { ListState } from '../src/list/list.ts';
import { openList } from '../src/list/store.ts';
import {
  carryOver, dismiss, dismissals, keepHere, NOTHING, readFrom, record, restore, undismiss, withPurchases,
} from '../src/runout/history.ts';
import { openHistory } from '../src/runout/store.ts';
import type { Remote } from '../src/runout/store.ts';
import { DAY } from '../src/runout/suggest.ts';
import type { Dismissal, Purchase } from '../src/runout/suggest.ts';

const NOW = 1000 * DAY;
const milk = { name: 'חלב', quantity: 2, category: 'dairy' };
const purchase = (id: string, at: number): Purchase => ({ id, ...milk, at });
const ids = (some: { id: string }[]) => some.map(({ id }) => id);

describe('the history on the phone', () => {
  test('a tick is recorded, survives clearing the list, and is forgotten when undone', () => {
    const added = keepList(addItem(EMPTY, 'a', NOW, milk));
    assert.equal(record(NOTHING, view(added).items, NOW), NOTHING);
    const bought = keepList(buy(added, added.items[0]!, NOW + 1));
    const history = record(NOTHING, view(bought).items, NOW);
    assert.deepEqual(history.purchases, [purchase('a', NOW + 1)]);
    assert.equal(record(history, view(bought).items, NOW), history, 'nothing new, nothing to save');

    const cleared = keepList(removeItems(bought, bought.items, NOW + 2));
    assert.equal(record(history, view(cleared).items, NOW), history);
    const undone = keepList(unbuy(bought, bought.items[0]!, NOW + 2, 'b'));
    assert.deepEqual(record(history, view(undone).items, NOW).purchases, []);
    const again = keepList(unbuy(bought, bought.items[0]!, NOW + DAY, 'b'));
    assert.deepEqual(ids(record(history, view(again).items, NOW).purchases), ['a'], 'needed again is not a mistake');
  });

  test('it stays small', () => {
    const old = { ...NOTHING, purchases: [purchase('old', NOW - 500 * DAY), purchase('new', NOW - DAY)] };
    const items = [{ id: 'a', ...milk, bought: NOW, created: 0, clock: {} }];
    assert.deepEqual(ids(record(old, items, NOW).purchases), ['new', 'a']);
  });

  test('damaged storage gives an empty history', () => {
    for (const saved of [null, '', '{', '{}', 'null', '[]']) assert.equal(restore(saved), NOTHING);
    const history = dismiss({ ...NOTHING, purchases: [purchase('a', 1)] }, 'x', 'חלב', 2);
    assert.deepEqual(restore(JSON.stringify(history)), history);
  });

  test('a dismissal counts at once, and can be undone before and after it was sent', () => {
    const waiting = dismiss(NOTHING, 'x', 'חלב', NOW);
    for (const history of [waiting, keepHere(waiting, NOW)]) {
      assert.deepEqual(ids(dismissals(history)), ['x']);
      assert.deepEqual(dismissals(undismiss(history, 'x')), []);
      assert.deepEqual(dismissals(keepHere(undismiss(history, 'x'), NOW)), []);
    }
  });

  test('the server decides about the time that was read, except for what it has not heard of', () => {
    const from = NOW - 10 * DAY;
    const known = { ...NOTHING, purchases: [purchase('old', from - 1), purchase('gone', from + 1), purchase('mine', NOW)] };
    const next = withPurchases(known, [purchase('theirs', NOW - DAY)], from, ['mine'], NOW);
    assert.deepEqual(ids(next.purchases), ['old', 'theirs', 'mine']);
  });

  test('everything is read at first and once a week, and otherwise the last weeks', () => {
    assert.ok(readFrom(NOTHING, NOW) < NOW - 300 * DAY);
    const full = withPurchases(NOTHING, [purchase('a', NOW - DAY)], readFrom(NOTHING, NOW), [], NOW);
    assert.equal(readFrom(full, NOW + DAY), NOW - 15 * DAY);
    assert.ok(readFrom(full, NOW + 8 * DAY) < NOW - 300 * DAY);
  });

  test('opening a household takes along what was bought before', () => {
    const local = keepHere(dismiss({ ...NOTHING, purchases: [purchase('a', 5), purchase('b', 6)] }, 'x', 'חלב', NOW), NOW);
    const onList = [{ id: 'b', ...milk, bought: 6, created: 0, clock: {} }];
    const { list, history } = carryOver(local, onList);
    assert.deepEqual(list, [{ kind: 'item', id: 'a', at: 5, fields: { ...milk, bought: 5, deleted: true } }]);
    assert.deepEqual(view({ ...EMPTY, queue: list }).items, []);
    assert.deepEqual(ids(history.purchases), ['a', 'b']);
    assert.deepEqual(ids(history.queue), ['x']);
  });
});

describe('the history beside an open list', () => {
  const add = (id: string) => (state: ListState) => addItem(state, id, Date.now(), milk);
  const tick = (id: string) => (state: ListState) => buy(state, view(state).items.find((item) => item.id === id)!, Date.now());

  async function world(remote: Remote | null, disk: { text: string | null } = { text: null }) {
    const list = openList({ load: async () => null, save: async () => undefined, send: null });
    await list.ready;
    const open = () => openHistory({
      list, remote, retryMs: 1, load: async () => disk.text, save: async (text) => { disk.text = text; },
    });
    return { list, open };
  }
  async function until(done: () => boolean) {
    for (let i = 0; i < 200 && !done(); i++) await new Promise((resolve) => setTimeout(resolve, 5));
    assert.ok(done());
  }

  test('alone on the phone: bought and cleared in a moment, and still known after a restart', async () => {
    const { list, open } = await world(null);
    const first = open();
    await first.ready;
    list.change(add('a'));
    list.change(tick('a'));
    list.change((state) => removeItems(state, view(state).items, Date.now()));
    first.dismiss('x', 'חלב');
    await first.saved();
    first.close();
    const second = open();
    await second.ready;
    assert.deepEqual(ids(second.get().purchases), ['a']);
    assert.deepEqual(ids(second.get().dismissals), ['x']);
    assert.deepEqual(second.get().queue, []);
    second.close();
  });

  test('without reception the copy serves, and a dismissal goes out later, once', async () => {
    let up = false;
    const server: Dismissal[] = [];
    const { open } = await world({
      readPurchases: async () => { if (!up) throw new Error('no reception'); return [purchase('theirs', Date.now() - DAY)]; },
      sendDismissals: async (changes) => {
        for (const change of changes) if (!('undone' in change)) server.push(change);
        return [...server];
      },
    }, { text: JSON.stringify({ ...NOTHING, purchases: [purchase('kept', Date.now() - 30 * DAY)] }) });
    const history = open();
    await history.ready;
    history.dismiss('x', 'חלב');
    assert.deepEqual(ids(history.get().purchases), ['kept']);
    assert.deepEqual(ids(dismissals(history.get())), ['x']);
    up = true;
    await until(() => history.get().queue.length === 0);
    assert.deepEqual(ids(server), ['x']);
    assert.deepEqual(ids(history.get().purchases), ['theirs'], 'all were read, so what the server lacks is gone');
    history.close();
  });

  test('it gives up after a few failures, until there is a reason to try again', async () => {
    let calls = 0;
    const { open } = await world({
      readPurchases: async () => { calls++; throw new Error('no such function'); }, sendDismissals: async () => [],
    });
    const history = open();
    await until(() => calls === 5);
    await new Promise((resolve) => setTimeout(resolve, 80));
    assert.equal(calls, 5);
    await history.refresh();
    assert.equal(calls, 6);
    history.close();
  });
});
