/**
 * Money helpers. Every amount in the database, the API and shared logic is an integer number
 * of paise (₹1 = 100 paise). Floats never hold money; format only at the edge with formatINR().
 */

/** An integer amount in paise. */
export type Paise = number;

export const PAISE_PER_RUPEE = 100;

export function isPaise(value: unknown): value is Paise {
  return typeof value === 'number' && Number.isSafeInteger(value);
}

/** Throws if the value is not a safe integer. Use at trust boundaries (DB rows, settings). */
export function assertPaise(value: number, label = 'amount'): Paise {
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(`${label} must be an integer number of paise, got ${String(value)}`);
  }
  return value;
}

/**
 * Converts a rupee amount (as written by a person, e.g. 799 or 12.5) to paise.
 * Only for constants, seeds and admin input. Rounds to the nearest paisa.
 */
export function rupees(amount: number): Paise {
  if (!Number.isFinite(amount)) throw new RangeError(`rupees() needs a finite number`);
  return Math.round(amount * PAISE_PER_RUPEE);
}

/** Paise → rupees as a number, for form fields only. Never feed the result back into pricing. */
export function toRupees(amount: Paise): number {
  return assertPaise(amount) / PAISE_PER_RUPEE;
}

const wholeFormatter = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});
const paiseFormatter = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** The minus sign used in the designs ("−₹100"), not a hyphen. */
export const MINUS = '−';

/**
 * Formats paise as Indian rupees with en-IN grouping: 12499900 → "₹1,24,999".
 * Whole-rupee amounts drop the decimals; anything with paise shows two decimals ("₹12.50").
 * Negative amounts use a true minus sign: "−₹100".
 */
export function formatINR(amount: Paise): string {
  assertPaise(amount);
  const abs = Math.abs(amount);
  const body =
    abs % PAISE_PER_RUPEE === 0
      ? wholeFormatter.format(abs / PAISE_PER_RUPEE)
      : paiseFormatter.format(abs / PAISE_PER_RUPEE);
  return `${amount < 0 ? MINUS : ''}₹${body}`;
}

/** Whole-number percentage saved versus MRP: (799, 999) → 20. Returns 0 when there is no saving. */
export function percentOff(price: Paise, mrp: Paise): number {
  assertPaise(price, 'price');
  assertPaise(mrp, 'mrp');
  if (mrp <= 0 || price >= mrp) return 0;
  return Math.round(((mrp - price) / mrp) * 100);
}

/**
 * A whole-number percentage of an amount, rounded down to the paisa so a discount never
 * exceeds the stated percentage. percentOf(10000, 12) → 1200.
 */
export function percentOf(amount: Paise, percent: number): Paise {
  assertPaise(amount);
  if (!Number.isFinite(percent) || percent < 0) throw new RangeError('percent must be ≥ 0');
  return Math.floor((amount * percent) / 100);
}

export function sumPaise(values: readonly Paise[]): Paise {
  let total = 0;
  for (const v of values) total += assertPaise(v);
  return total;
}
