// The chains to read, by the portal each one publishes on. The user names on publishedprices.co.il are public and
// have no password: the chains publish them so that anyone can read the files.
export type Chain = { key: string; name: string } & (
  | { portal: 'shufersal' }
  | { portal: 'carrefour' }
  | { portal: 'superpharm' }
  | { portal: 'published'; user: string }
  | { portal: 'bina'; prefix: string; chainId: string }
);

export const CHAINS: Chain[] = [
  { key: 'shufersal', name: 'שופרסל', portal: 'shufersal' },
  { key: 'carrefour', name: 'קרפור', portal: 'carrefour' },
  { key: 'superpharm', name: 'סופר-פארם', portal: 'superpharm' },
  { key: 'ramilevy', name: 'רמי לוי', portal: 'published', user: 'RamiLevi' },
  { key: 'osherad', name: 'אושר עד', portal: 'published', user: 'osherad' },
  { key: 'yohananof', name: 'יוחננוף', portal: 'published', user: 'yohananof' },
  { key: 'tivtaam', name: 'טיב טעם', portal: 'published', user: 'TivTaam' },
  { key: 'keshet', name: 'קשת טעמים', portal: 'published', user: 'Keshet' },
  { key: 'doralon', name: 'דור אלון', portal: 'published', user: 'doralon' },
  { key: 'stopmarket', name: 'סטופמרקט', portal: 'published', user: 'Stop_Market' },
  { key: 'politzer', name: 'פוליצר', portal: 'published', user: 'politzer' },
  { key: 'salachdabach', name: 'סאלח דבאח', portal: 'published', user: 'SalachD' },
  { key: 'freshmarket', name: 'פרש מרקט', portal: 'published', user: 'freshmarket' },
  { key: 'shukhair', name: 'שוק העיר', portal: 'bina', prefix: 'shuk-hayir', chainId: '7290058148776' },
  { key: 'supersapir', name: 'סופר ספיר', portal: 'bina', prefix: 'supersapir', chainId: '7290058156016' },
  { key: 'goodpharm', name: 'גוד פארם', portal: 'bina', prefix: 'goodpharm', chainId: '7290058197699' },
  { key: 'kingstore', name: 'קינג סטור', portal: 'bina', prefix: 'kingstore', chainId: '7290058108879' },
  { key: 'zolvebegadol', name: 'זול ובגדול', portal: 'bina', prefix: 'zolvebegadol', chainId: '7290058173198' },
  { key: 'maayan2000', name: 'מעיין 2000', portal: 'bina', prefix: 'maayan2000', chainId: '7290058159628' },
];
