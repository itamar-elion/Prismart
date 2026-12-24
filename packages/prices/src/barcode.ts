const checkDigit = (digits: string): number =>
  (10 - ([...digits].reverse().reduce((sum, digit, i) => sum + Number(digit) * (i % 2 ? 1 : 3), 0) % 10)) % 10;

/** Chains give their own products numbers that look like barcodes. A real one ends in a digit that checks the others. */
export function isBarcode(code: string): boolean {
  const matches = (full: string) => checkDigit(full.slice(0, -1)) === Number(full.at(-1));
  if (/^\d{8,14}$/.test(code)) return matches(code);
  if (!/^\d{7}$/.test(code)) return false;
  // A short American barcode that lost its leading 0: six digits that stand for ten, and the check digit.
  const [a, b, c, d, e, f] = code as unknown as string[];
  const ten = f! <= '2' ? `${a}${b}${f}0000${c}${d}${e}` : f === '3' ? `${a}${b}${c}00000${d}${e}`
    : f === '4' ? `${a}${b}${c}${d}00000${e}` : `${a}${b}${c}${d}${e}0000${f}`;
  return matches(`${ten}${code[6]}`);
}
