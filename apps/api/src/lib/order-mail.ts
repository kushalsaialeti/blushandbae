import type { orders } from '../db/schema';
import type { RouteContext } from '../routes/context';
import { signOrderToken } from './order-token';

type OrderRow = typeof orders.$inferSelect;

/**
 * Emails the order confirmation once an order is confirmed (COD at once, online when paid).
 * A failed email is logged, never surfaced: the order is already safe.
 */
export async function sendOrderConfirmation(ctx: RouteContext, order: OrderRow): Promise<void> {
  try {
    const token = await signOrderToken(ctx.env, order.number);
    await ctx.notifier.orderConfirmation({
      to: order.email,
      name: order.customerName,
      orderNumber: order.number,
      total: order.total,
      paymentMethod: order.paymentMethod,
      orderUrl: `${ctx.env.WEB_ORIGIN}/orders/${order.number}/success?t=${encodeURIComponent(token)}`,
    });
  } catch (err: unknown) {
    ctx.logger.error(
      { err: err instanceof Error ? err.message : String(err), order: order.number },
      'order confirmation email failed',
    );
  }
}
