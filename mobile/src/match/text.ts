import type { Option } from '@prismart/match';

const shekels = (price: number) => price.toFixed(2);

/** The small print of a product: what the title doesn't already say, and what it costs. */
export function optionText({ name, maker, size, priceFrom, priceTo, chains, choice }: Option, title = name) {
  const range = priceFrom === priceTo ? shekels(priceFrom) : `${shekels(priceFrom)} עד ${shekels(priceTo)}`;
  return {
    details: [title === name ? '' : name, title.includes(maker) ? '' : maker, size, chains > 1 ? `ב־${chains} רשתות` : 'ברשת אחת']
      .filter(Boolean).join(' · '),
    price: `${range} ₪${choice.byWeight ? ' לק״ג' : ''}`,
  };
}
