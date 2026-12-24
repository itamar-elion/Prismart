/** Whole agorot. Everything inside this package, and everything it returns, is in agorot; what it takes is in shekels. */
export type Agorot = number;

export const toAgorot = (shekels: number): Agorot => Math.round((shekels + Number.EPSILON) * 100);

/** Hundredths of a percent, so that 33.33% is a whole number too. */
export const toBasisPoints = (percent: number): number => Math.round(percent * 100);

/** Half an agora rounds up. */
export const share = (amount: Agorot, basisPoints: number): Agorot => Math.floor((amount * basisPoints + 5000) / 10000);

/** The price of a weight, from the price of a kilogram. */
export const byWeight = (perKilo: Agorot, grams: number): Agorot => Math.floor((perKilo * grams + 500) / 1000);

/** Splits an amount in proportion to the weights. The parts always add up to exactly the amount. */
export function allocate(amount: Agorot, weights: number[]): Agorot[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  let seen = 0;
  let given = 0;
  return weights.map((weight) => {
    seen += weight;
    const upTo = sum ? Math.floor((amount * seen) / sum) : 0;
    const part = upTo - given;
    given = upTo;
    return part;
  });
}
