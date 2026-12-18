const inrFormatter = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * Formats integer paise to Indian Rupee string, e.g. 90000 -> "₹900.00".
 */
export function formatPaise(paise: number): string {
  const sign = paise < 0 ? '-' : '';
  const absRupees = Math.abs(paise) / 100;
  return `${sign}₹${inrFormatter.format(absRupees)}`;
}

/**
 * Parses a decimal rupee string (e.g. "900", "900.5", "900.50") into exact integer paise
 * using string arithmetic to avoid IEEE-754 floating-point precision loss.
 * Returns null if the string is not a valid up-to-2-decimal non-negative number.
 */
export function parseRupeesToPaise(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) {
    return null;
  }

  const [wholePart, fracPart = ''] = trimmed.split('.');
  const paddedFrac = fracPart.padEnd(2, '0');
  const paise = Number(wholePart) * 100 + Number(paddedFrac);

  if (!Number.isSafeInteger(paise)) {
    return null;
  }

  return paise;
}
