import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { DAY, suggest } from '../src/runout/suggest.ts';
import type { Purchase } from '../src/runout/suggest.ts';
import { simulateMany } from './simulate.ts';

/** Bought on these days, one each time unless said otherwise. */
const bought = (name: string, days: number[], quantity: number | number[] = 1): Purchase[] => days.map((day, i) => ({
  id: `${name}${day}`, name, category: 'dairy', at: day * DAY, quantity: Array.isArray(quantity) ? quantity[i]! : quantity,
}));
const every = (gap: number, times: number, from = 0) => Array.from({ length: times }, (_, i) => from + i * gap);
/** Something small bought every other day up to `until`, so that the household is plainly at home. */
const daily = (until: number) => every(2, Math.floor(until / 2) + 1).flatMap((day) => bought(`משהו ${day}`, [day]));
const names = (purchases: Purchase[], day: number, more: Partial<Parameters<typeof suggest>[0]> = {}) =>
  suggest({ purchases: [...purchases, ...daily(day)], now: day * DAY, ...more }).map(({ name }) => name);
/** The first day from `from` on which it is suggested. */
const firstDay = (purchases: Purchase[], from: number, more?: Parameters<typeof names>[2]) => {
  for (let day = from; day < from + 200; day++) if (names(purchases, day, more).length) return day;
  return null;
};

describe('when something is suggested', () => {
  const weekly = bought('קוטג׳', every(7, 6)); // last on day 35

  test('about when its usual gap has passed, and not before', () => {
    for (let day = 35; day < 40; day++) assert.deepEqual(names(weekly, day), [], `day ${day}`);
    const day = firstDay(weekly, 36)!;
    assert.ok(day >= 41 && day <= 43, `day ${day}`);
    const [one] = suggest({ purchases: weekly, now: 42 * DAY });
    assert.equal(one!.name, 'קוטג׳');
    assert.equal(one!.category, 'dairy');
    assert.ok(Math.abs(one!.out / DAY - 42) < 0.01);
    assert.ok(one!.sure > 0.8 && one!.sure <= 1);
  });

  test('only from the third purchase', () => {
    assert.equal(firstDay(bought('חלב', [0, 7]), 8), null);
    assert.equal(firstDay(bought('חלב', [0]), 1), null);
    assert.ok(firstDay(bought('חלב', [0, 7, 14]), 15));
    assert.equal(firstDay(bought('חלב', [0, 7, 7.2]), 8), null, 'twice on one day is one purchase');
  });

  test('never what is already on the list, however it is spelled', () => {
    assert.deepEqual(names(weekly, 42, { open: ["  קוטג' "] }), []);
    assert.deepEqual(names(weekly, 42, { open: ['חלב'] }), ['קוטג׳']);
  });

  test('spellings of one product count together, and matching can say more', () => {
    const mixed = [...bought('קוטג׳', [0, 14, 28]), ...bought("קוטג'", [7, 21]), ...bought('2 קוטג׳', [35])];
    assert.deepEqual(names(mixed, 42), ['2 קוטג׳']);
    const brands = [...bought('קוטג׳ א', [0, 14, 28]), ...bought('קוטג׳ ב', [7, 21, 35])];
    assert.deepEqual(names(brands, 42), []);
    assert.deepEqual(names(brands, 42, { group: (name) => name.split(' ')[0]! }), ['קוטג׳ ב']);
  });

  test('also what is bought every month or two', () => {
    for (const gap of [30, 60]) {
      const day = firstDay(bought('אבקת כביסה', every(gap, 6)), 5 * gap + 1)!;
      assert.ok(day >= 5.85 * gap && day <= 6.3 * gap, `${gap}: day ${day}`);
    }
  });

  test('no longer once it is not bought any more', () => {
    assert.deepEqual(names(weekly, 35 + 13), ['קוטג׳'], 'a skipped shopping');
    assert.deepEqual(names(weekly, 35 + 15), []);
    assert.deepEqual(names(weekly, 35 + 60), []);
  });

  test('not when the gaps say nothing', () => {
    assert.equal(firstDay(bought('שמפו', [0, 3, 40, 45, 110, 112]), 113), null);
  });

  test('the most certain first', () => {
    const uneven = bought('לחם', [0, 5, 14, 19, 28, 35]);
    const found = suggest({ purchases: [...uneven, ...weekly], now: 42.5 * DAY });
    assert.equal(found[0]!.name, 'קוטג׳');
    assert.deepEqual(found.map(({ sure }) => sure), found.map(({ sure }) => sure).sort((a, b) => b - a));
  });
});

describe('what the gap allows for', () => {
  test('a double quantity lasts twice as long', () => {
    const quantities = [1, 2, 1, 2, 1, 1];
    const days = [0, 5, 15, 20, 30, 35];
    const single = firstDay(bought('חלב', days, quantities), 36)! - 35;
    const double = firstDay(bought('חלב', days, [1, 2, 1, 2, 1, 2]), 36)! - 35;
    assert.ok(single >= 4 && single <= 6, `${single}`);
    assert.ok(double >= 8 && double <= 11, `${double}`);
  });

  test('one missed trip does not change the usual gap', () => {
    const usual = firstDay(bought('חלב', every(7, 7)), 43)! - 42;
    const missed = firstDay(bought('חלב', [0, 7, 14, 28, 35, 42]), 43)! - 42;
    assert.ok(Math.abs(missed - usual) <= 1, `${usual} ${missed}`);
  });

  test('a holiday away does not count as days of eating', () => {
    const home = (from: number, to: number) => every(2, (to - from) / 2 + 1, from).flatMap((day) => bought(`משהו ${day}`, [day]));
    const milk = bought('חלב', [0, 7, 14, 21, 28]);
    const back = [...milk, ...home(0, 30), ...home(58, 58)]; // away from day 30 to day 58
    assert.deepEqual(suggest({ purchases: back, now: 58 * DAY }).map(({ name }) => name), ['חלב'], 'still remembered');
  });

  test('a new habit replaces the old one', () => {
    const milk = bought('חלב', [...every(14, 6), ...every(5, 9, 75)]); // last on day 115
    const day = firstDay(milk, 116)! - 115;
    assert.ok(day >= 4 && day <= 6, `${day}`);
  });

  test('whoever shops once a week is asked before that day, not after it', () => {
    const shop = every(7, 9).flatMap((day) => every(1, 12).flatMap((n) => bought(`מוצר ${day} ${n}`, [day])));
    const bread = bought('קמח', every(14, 5)); // last on day 56, usually out by day 70
    const asked = (day: number) => suggest({ purchases: [...shop, ...bread], now: day * DAY }).some(({ name }) => name === 'קמח');
    const from = every(1, 14, 57).find(asked)!;
    assert.ok(from >= 67 && from <= 70, `day ${from}`);
  });
});

describe('"still have some"', () => {
  const weekly = bought('קוטג׳', every(7, 6));
  const said = (...days: number[]) => ({ dismissals: days.map((day) => ({ id: `${day}`, name: 'קוטג׳', at: day * DAY })) });

  test('quiets the product for part of its gap, and others not at all', () => {
    const both = [...weekly, ...bought('חלב', every(7, 6))];
    assert.deepEqual(names(both, 42, said(42)), ['חלב']);
    const day = firstDay(weekly, 42, said(42))!;
    assert.ok(day >= 44 && day <= 46, `day ${day}`);
  });

  test('quiets it longer each time', () => {
    const long = bought('סוכר', every(30, 6)); // last on day 150, usually out on day 180
    const quiet = (days: number[]) => {
      const dismissals = days.map((day) => ({ id: `${day}`, name: 'סוכר', at: day * DAY }));
      const next = firstDay(long, days.at(-1)!, { dismissals });
      return next && next - days.at(-1)!;
    };
    assert.ok(quiet([176])! >= 10 && quiet([176])! < 15, `${quiet([176])}`);
    assert.ok((quiet([164, 176]) ?? 99) >= 20, `${quiet([164, 176])}`);
    assert.equal(quiet([175.9, 176]), quiet([176]), 'both of them saying so is once');
  });

  test('is forgotten once the product is bought twice without it', () => {
    const go = bought('קוטג׳', every(7, 12)); // last on day 77
    assert.equal(firstDay(go, 84, said(21, 28, 84)), firstDay(go, 84, said(84)));
  });
});

test('nothing bought, nothing said', () => {
  assert.deepEqual(suggest({ purchases: [], now: DAY }), []);
});

test('a year of two people: mostly right, and few lines', () => {
  const year = simulateMany(4);
  assert.ok(year.right / year.suggestions > 0.7, `right ${year.right / year.suggestions}`);
  assert.ok(year.wrong / year.suggestions < 0.2, `wrong ${year.wrong / year.suggestions}`);
  assert.ok(year.suggestions > 150, `${year.suggestions}`);
});
