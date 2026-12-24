import assert from 'node:assert/strict';
import { test } from 'node:test';
import { boughtItems, groups, shops, unanswered } from '../src/list/groups.ts';
import {
  addItem, buy, carryOver, confirm, editItem, EMPTY, keepHere, MAX_SENT, removeItems, restore, restoreItems, setMatch,
  setPlace, toSend, unbuy, view,
} from '../src/list/list.ts';
import type { ListState } from '../src/list/list.ts';

const HOUR = 3_600_000;
const milk = { name: 'חלב', quantity: 1, category: 'dairy' };
const names = (state: ListState) => view(state).items.map((item) => item.name);

test('a change shows at once and survives a restart of the app', () => {
  const state = addItem(EMPTY, 'a', 1, { ...milk, name: '  חלב   טרי ' });
  assert.deepEqual(names(state), ['חלב טרי']);
  assert.deepEqual(restore(JSON.stringify(state)), state);
});

test('an empty name adds nothing, and damaged storage gives an empty list', () => {
  assert.equal(addItem(EMPTY, 'a', 1, { ...milk, name: '  ' }), EMPTY);
  for (const saved of [null, '', '{', '{}', 'null', '[]']) assert.equal(restore(saved), EMPTY);
});

test('a lost answer: the same changes are sent again, and the item still shows once', () => {
  const state = addItem(EMPTY, 'a', 1, milk);
  const later = { ...state, items: view(state).items }; // it arrived, but this phone never heard so
  assert.equal(toSend(later).length, 1);
  assert.deepEqual(names(later), ['חלב']);
});

test('changes made while sending stay queued and visible', () => {
  let state = addItem(EMPTY, 'a', 1, milk);
  const sent = toSend(state).length;
  const answer = view(state);
  state = addItem(state, 'b', 2, { ...milk, name: 'לחם' });
  state = confirm(state, sent, answer);
  assert.deepEqual(names(state), ['חלב', 'לחם']);
  assert.equal(state.queue.length, 1);
});

test('a long queue goes in parts', () => {
  let state = EMPTY;
  for (let i = 0; i < MAX_SENT + 5; i++) state = addItem(state, `${i}`, i, milk);
  assert.equal(toSend(state).length, MAX_SENT);
  assert.equal(confirm(state, MAX_SENT, view(state)).queue.length, 5);
});

test('an edit beats what is known even when this clock runs behind', () => {
  let state = keepHere(addItem(EMPTY, 'a', 1000, milk));
  state = editItem(state, state.items[0]!, 10, { quantity: 4 });
  assert.equal(view(state).items[0]!.quantity, 4);
});

test('a newer change of someone else wins over an older one waiting here', () => {
  const server = keepHere(addItem(EMPTY, 'a', 1, milk));
  const mine = editItem(server, server.items[0]!, 100, { quantity: 4 });
  const theirs = keepHere(editItem(server, server.items[0]!, 200, { quantity: 9 }));
  assert.equal(view({ ...mine, items: theirs.items }).items[0]!.quantity, 9);
});

test('an edit of an item someone else deleted does not bring it back', () => {
  let state = keepHere(addItem(EMPTY, 'a', 1, milk));
  state = editItem(state, state.items[0]!, 2, { quantity: 2 });
  assert.deepEqual(names({ ...state, items: [] }), []);
});

test('a deletion can be undone before and after it was sent', () => {
  const state = keepHere(addItem(EMPTY, 'a', 5, { ...milk, quantity: 3 }));
  const item = state.items[0]!;
  const removed = removeItems(state, [item], 5);
  assert.deepEqual(names(removed), []);
  for (const now of [removed, keepHere(removed)]) {
    const [back] = view(restoreItems(now, [item], 5)).items;
    assert.equal(back?.id, 'a');
    assert.equal(back?.quantity, 3);
  }
});

test('unticking soon undoes the purchase; unticking later asks for a new one', () => {
  const added = keepHere(addItem(EMPTY, 'a', 1, milk));
  const bought = keepHere(buy(added, added.items[0]!, HOUR));
  const after = (now: number) =>
    view(unbuy(bought, bought.items[0]!, now, 'b')).items.map((item) => [item.id, item.bought]);
  assert.deepEqual(after(2 * HOUR), [['a', null]]);
  assert.deepEqual(after(9 * HOUR), [['b', null]]);
});

test('the list is grouped by place, the supermarket first and what was bought apart', () => {
  let state = addItem(EMPTY, 'a', 1, { name: 'עוף', quantity: 1, category: 'meat' });
  state = addItem(state, 'b', 2, { name: 'אורז', quantity: 1, category: 'pantry' });
  state = addItem(state, 'c', 3, milk);
  state = addItem(state, 'd', 4, { name: 'לחם', quantity: 1, category: 'bread' });
  state = setPlace(state, 'meat', ' הקצב ', 5);
  state = buy(state, view(state).items[3]!, 6);
  assert.deepEqual(groups(view(state)).map(({ place, items }) => [place, items.map((item) => item.name)]),
    [[null, ['חלב', 'אורז']], ['הקצב', ['עוף']]]);
  assert.deepEqual(boughtItems(view(state)).map((item) => item.name), ['לחם']);
  assert.deepEqual(shops(view(state).places), ['הקצב']);
});

test('a category worth asking about is asked once, and "supermarket" is an answer', () => {
  let state = addItem(EMPTY, 'a', 1, milk);
  assert.equal(unanswered(view(state)), null);
  state = addItem(state, 'b', 2, { name: 'עוף', quantity: 1, category: 'meat' });
  state = addItem(state, 'c', 3, { name: 'גזר', quantity: 1, category: 'produce' });
  assert.equal(unanswered(view(state)), 'meat');
  state = setPlace(state, 'meat', null, 4);
  assert.equal(unanswered(view(state)), 'produce');
  state = setPlace(state, 'produce', 'הירקן', 5);
  state = addItem(state, 'd', 6, { name: 'בשר טחון', quantity: 1, category: 'meat' });
  assert.equal(unanswered(view(keepHere(state))), null);
});

test('a list kept on one phone moves whole into a household', () => {
  let local = addItem(EMPTY, 'a', 1, milk);
  local = addItem(local, 'b', 2, { ...milk, name: 'לחם' });
  local = keepHere(setPlace(buy(local, view(local).items[1]!, 3), 'bread', 'המאפייה', 4));
  assert.equal(local.queue.length, 0);
  const moved = view(carryOver(local));
  assert.deepEqual(moved.items.map(({ id, name, bought }) => [id, name, bought]), [['a', 'חלב', null], ['b', 'לחם', 3]]);
  assert.deepEqual(moved.places, local.places);
});

test('a product is chosen once for a name, changed, and put off', () => {
  const choice = { label: 'חלב 3%', anyBrand: false, byWeight: false, barcodes: ['1'], chainCodes: {} };
  let state = setMatch(EMPTY, '2 חלב', choice, 100);
  assert.deepEqual(view(state).matches, [{ name: 'חלב', choice, at: 100 }]);
  state = setMatch(keepHere(state), 'חלב', { ...choice, barcodes: ['2'] }, 50);
  assert.deepEqual(view(state).matches.map((match) => match.choice?.barcodes), [['2']], 'even when this clock runs behind');
  assert.deepEqual(view(setMatch(state, 'חלב', null, 200)).matches, [{ name: 'חלב', choice: null, at: 200 }]);
  assert.deepEqual(view(carryOver(state)).matches, view(state).matches);

  const loose = setMatch(EMPTY, 'חצי קילו עגבניות', { ...choice, byWeight: true }, 1);
  assert.equal(view(setMatch(loose, 'קילו עגבניות', null, 2)).matches.length, 1);
});

test('a list saved before products could be chosen still opens', () => {
  const { matches, ...old } = addItem(EMPTY, 'a', 1, milk);
  assert.deepEqual(restore(JSON.stringify(old)), { ...old, matches });
});
