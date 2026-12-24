import assert from 'node:assert/strict';
import { test } from 'node:test';
import { guessCategory, sameName } from '../src/list/categories.ts';

const EXPECTED: Record<string, string[]> = {
  produce: ['עגבניות', 'עגבניות שרי', 'תפוחי אדמה', '2 מלפפונים', 'פטרוזיליה', 'הבננות', 'בצל ירוק', 'גִּינְגֵ\'ר'],
  meat: ['חזה עוף', 'בשר טחון', 'פילה סלמון', 'שניצל תירס', 'כרעיים'],
  bread: ['לחם', 'לחם מלא פרוס', 'חלה לשבת', 'פיתות', 'עוגת שמרים'],
  dairy: ['חלב', 'חלב 3%', 'ביצים L', 'קוטג׳ 5%', "קוטג'", 'גבינה צהובה', 'חלב סויה', 'שמנת מתוקה'],
  deli: ['סלט חצילים', 'חומוס', 'מלפפונים חמוצים'],
  frozen: ['אפונה קפואה', 'ירקות קפואים', 'עוף קפוא', 'גלידת וניל קפואה', 'בצק עלים'],
  pantry: ['רוטב עגבניות', 'שמן זית', 'קמח תירס', 'חמאת בוטנים', 'רסק עגבניות', 'גרגירי חומוס', 'פלפל שחור', 'אורז בסמטי'],
  snacks: ['שוקולד חלב', 'במבה', 'צ׳יפס'],
  drinks: ['מיץ תפוזים', 'קולה זירו', 'יין אדום', 'מים מינרליים'],
  cleaning: ['נייר טואלט', 'סבון כלים', 'אבקת כביסה', 'שקיות אשפה', 'מרכך כביסה'],
  care: ['שמפו', 'משחת שיניים', 'סבון ידיים', 'מרכך שיער'],
  baby: ['חיתולים', 'מגבונים'],
  pets: ['אוכל לחתול'],
  other: ['מתנה ליום הולדת', '', '123', 'xyz'],
};

for (const [category, names] of Object.entries(EXPECTED)) {
  test(`guesses ${category}`, () => {
    for (const name of names) assert.equal(guessCategory(name), category, name);
  });
}

test('repeats a category that was chosen for the same name', () => {
  const known = [{ name: 'חומוס', category: 'pantry' }];
  assert.equal(guessCategory(' חומוס ', known), 'pantry');
  assert.equal(guessCategory('חומוס אסלי', known), 'deli');
});

test('the same name is recognised whatever the marks, and another product is not', () => {
  assert.ok(sameName("קוטג'", 'קוטג '));
  assert.ok(!sameName('חלב', 'חלב סויה'));
  assert.ok(sameName('מלפפון', 'מלפפונים'));
  assert.ok(sameName('העגבניות', 'עגבניה'));
  assert.ok(!sameName('תפוח', 'תפוח אדמה'));
});

test('names without letters are compared as they are written', () => {
  assert.ok(!sameName('🍕', '🍎'));
  assert.ok(sameName('🍕', ' 🍕 '));
  assert.ok(!sameName('🍕', ''));
});
