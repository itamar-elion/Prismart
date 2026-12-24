import type { Agorot } from '@prismart/basket';

/** Where an amount comes from. 'receipt' is what was really paid: a receipt says so, or a person typed it. */
export type From = 'estimate' | 'receipt';

export type TripLine = {
  id: string;
  name: string;
  quantity: number;
  category: string;
  /** The barcode of the product. null: not known. */
  code: string | null;
  /** For the whole line. null: not known, which is never zero. */
  price: Agorot | null;
  priceFrom: From;
};

/** A trip that is over. */
export type FinishedTrip = {
  id: string;
  finishedAt: number;
  /** `id` is '<chain>:<store id>'. A place that isn't in the price files has only a name. */
  shop: { id: string | null; chain: string | null; name: string };
  total: Agorot | null;
  totalFrom: From;
  lines: TripLine[];
};
