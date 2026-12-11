/**
 * The stock ledger (stock_movements) is written by a database trigger on variants.stock
 * (migration 0013). Code that changes stock for an order names why, for the rest of its
 * transaction; anything that doesn't is recorded as an admin edit.
 */
import type { StockReason } from '@bb/shared';
import { sql } from 'drizzle-orm';
import type { Db } from '../db/client';

/** Must run inside the transaction that changes the stock (the settings are transaction-local). */
export async function stockContext(
  tx: Db,
  reason: StockReason,
  orderNumber: string | null,
): Promise<void> {
  await tx.execute(
    sql`select set_config('bb.stock_reason', ${reason}, true), set_config('bb.stock_order', ${orderNumber ?? ''}, true)`,
  );
}
