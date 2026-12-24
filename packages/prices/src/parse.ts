import { isBarcode } from './barcode.ts';
import { blocks, fields } from './xml.ts';

export type Branch = { storeId: string; name: string; address: string; city: string };
export type Item = {
  /** The chain's own code, without leading zeros. */
  code: string;
  /** The same in every chain. None for the chain's internal codes: produce, meat, bakery. */
  barcode: string | null;
  name: string;
  manufacturer: string;
  quantity: number | null;
  unit: string;
  weighted: boolean;
  price: number;
};

export function toNumber(value: string | undefined): number | null {
  if (!value) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

export const plainId = (value: string): string => (/^\d+$/.test(value.trim()) ? String(Number(value)) : value.trim());
export const plainCode = (value: string | undefined): string => (value ?? '').trim().replace(/^0+/, '');

export function parseBranches(xml: string): Branch[] {
  const out: Branch[] = [];
  for (const block of blocks(xml, 'store')) {
    const f = fields(block);
    if (f.storeid) out.push({ storeId: plainId(f.storeid), name: f.storename ?? '', address: f.address ?? '', city: f.city ?? '' });
  }
  return out;
}

export function parseItems(xml: string): Item[] {
  const out = new Map<string, Item>();
  for (const block of blocks(xml, 'item')) {
    const f = fields(block);
    const code = plainCode(f.itemcode);
    const price = toNumber(f.itemprice);
    if (!code || !price || price <= 0) continue;
    out.set(code, {
      code,
      barcode: isBarcode(code) ? code : null,
      name: f.itemname || f.itemnm || '',
      manufacturer: f.manufacturername || f.manufacturename || '',
      quantity: toNumber(f.quantity),
      unit: f.unitqty ?? '',
      weighted: f.bisweighted === '1',
      price,
    });
  }
  return [...out.values()];
}

/** `PriceFull<chain>-<sub-chain>-<store>-<date>-<time>.gz`, or `PriceFull<chain>-<store>-<date and time>.gz`. */
export function fileStoreAndTime(name: string): { storeId: string; time: string } | null {
  const parts = name.split('/').pop()!.replace(/\.(gz|xml|zip)$/i, '').split('-');
  const date = parts.findIndex((part, i) => i >= 2 && /^\d{8,}$/.test(part));
  return date < 0 ? null : { storeId: plainId(parts[date - 1]!), time: parts.slice(date).join('') };
}

/** The newest file of each branch. */
export function newest(names: Iterable<string>): Map<string, string> {
  const best = new Map<string, { time: string; name: string }>();
  for (const name of names) {
    const file = fileStoreAndTime(name);
    if (file && !(best.get(file.storeId) && best.get(file.storeId)!.time >= file.time)) {
      best.set(file.storeId, { time: file.time, name });
    }
  }
  return new Map([...best].map(([storeId, { name }]) => [storeId, name]));
}

const JERUSALEM = '3000'; // the Central Bureau of Statistics' code

/** Many cities have a Jerusalem street, so without a city only the branch's name, or an address that ends in it, counts. */
export function inJerusalem({ city, name, address }: Branch): boolean {
  if (/וולט|wolt/i.test(name)) return false; // delivery prices, and nobody can shop there
  if (/ירושלים/.test(city) || plainId(city) === JERUSALEM) return true;
  if (city && plainId(city) !== '0' && !/^unknown$/i.test(city)) return false;
  return /ירושלים/.test(name) || /\d.*ירושלים\s*$/.test(address);
}
