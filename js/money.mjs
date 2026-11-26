// Integer-cent arithmetic shared by every engine.
// Rounding policy: every money line is held as an integer number of cents and every
// multiplication by a rate rounds half away from zero to the nearest cent, one line at a time,
// the way a paper Schedule SE or Form 1040 worksheet is filled in line by line.

/** Dollars (at most 2 decimals, already validated) to integer cents. */
export function toCents(dollars) {
  if (!Number.isFinite(dollars)) throw new RangeError('toCents needs a finite number');
  const sign = dollars < 0 ? -1 : 1;
  return sign * Math.round(Math.abs(dollars) * 100);
}

/** Integer cents to dollars. */
export function toDollars(cents) {
  return cents / 100;
}

/**
 * Exact integer (a * num / den), rounded half away from zero.
 * a, num and den must be safe integers and |a * num| must stay below 2^53.
 */
export function mulDivHalfUp(a, num, den) {
  if (!Number.isSafeInteger(a) || !Number.isSafeInteger(num) || !Number.isSafeInteger(den) || den <= 0) {
    throw new RangeError('mulDivHalfUp needs safe integers and a positive denominator');
  }
  const product = a * num;
  if (!Number.isSafeInteger(product)) throw new RangeError('mulDivHalfUp product overflow');
  const sign = product < 0 ? -1 : 1;
  const p = Math.abs(product);
  let q = Math.floor(p / den);
  const r = p - q * den;
  if (2 * r >= den) q += 1;
  return sign * q;
}

/** Percent (up to 4 decimals) to parts per million of the whole, so 15.3% becomes 153000. */
export function pctToPpm(pct) {
  return Math.round(pct * 10000);
}

/** cents * pct%, rounded half up to the cent. */
export function applyPct(cents, pct) {
  return mulDivHalfUp(cents, pctToPpm(pct), 1000000);
}

/** Split integer cents into n parts that differ by at most one cent and sum exactly. */
export function splitEven(cents, n) {
  const base = Math.trunc(cents / n);
  let rest = cents - base * n;
  const step = rest < 0 ? -1 : 1;
  const out = [];
  for (let i = 0; i < n; i += 1) {
    if (rest !== 0) {
      out.push(base + step);
      rest -= step;
    } else out.push(base);
  }
  return out;
}

export const sum = (arr) => arr.reduce((a, b) => a + b, 0);
