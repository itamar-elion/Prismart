// The clubs and cards whose promotions are counted, for whoever says they have one. Only those that anyone can join and
// that the chain's files name the same way every day. Promotions for workers, unions and the like stay out.

export type Club = { id: string; chain: string; name: string };

/** `written`: how the chain names it in its promotions. */
const KNOWN: (Club & { written: string })[] = [
  { id: 'shufersal-card', chain: 'shufersal', name: 'כרטיס אשראי של שופרסל', written: '2 - מועדון אשראי של הקמעונאי' },
  { id: 'carrefour-card', chain: 'carrefour', name: 'כרטיס אשראי של קרפור', written: '2=מועדון קרפור אשראי' },
  { id: 'carrefour-app', chain: 'carrefour', name: 'מועדון האפליקציה של קרפור', written: '2=מועדון אפליקציה' },
  { id: 'superpharm-lifestyle', chain: 'superpharm', name: 'מועדון לייף סטייל של סופר-פארם', written: '2=לייף סטייל' },
];

export const CLUBS: readonly Club[] = KNOWN;

/** Which of them a promotion is for: any one is enough. Carrefour writes two as one, "(2=…|2=…)". */
export function clubsIn(chain: string, written: string[]): string[] {
  const names = new Set(written.flatMap((text) => text.replace(/^\s*\(([^()]*)\)\s*$/, '$1').split('|')).map((name) => name.trim()));
  return KNOWN.filter((club) => club.chain === chain && names.has(club.written)).map(({ id }) => id);
}
