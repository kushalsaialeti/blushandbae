/**
 * Orders (/api/orders). Placing an order and paying for it need a signed-in customer (owner
 * request 2026-12-10): the server prices the bag from the database, reserves the stock and, for
 * online payment, creates the Razorpay order. An order opens with its access token (success page)
 * or for the customer who placed it; the track page finds one by order number + phone.
 */
import {
  createOrderSchema,
  orderAccessQuerySchema,
  orderNumberSchema,
  trackOrderSchema,
  type CreateOrderResponse,
  type PaymentInit,
} from '@bb/shared';
import { Router, type Request } from 'express';
import { addresses, type orders } from '../db/schema';
import { currentCustomer, optionalCustomer, requireCustomer } from '../lib/auth';
import { HttpError, notFound, parse } from '../lib/http';
import { sendOrderConfirmation } from '../lib/order-mail';
import { signOrderToken, verifyOrderToken } from '../lib/order-token';
import { limiter } from '../lib/rate-limit';
import {
  attachGatewayOrder,
  cancelPending,
  createOrder,
  findOrderByNumber,
  isPayable,
  orderView,
} from '../services/orders';
import { logPayment } from '../services/payment-log';
import { PaymentGatewayError } from '../services/payments';
import type { RouteContext } from './context';

type OrderRow = typeof orders.$inferSelect;

const gatewayDown = () =>
  new HttpError(
    502,
    'payment_gateway',
    'We couldn’t start the payment. Please try again in a moment.',
  );

export function ordersRouter(ctx: RouteContext): Router {
  const r = Router();
  const strict = limiter(ctx.rateLimits.checkout, { store: { db: ctx.db, name: 'orders' } });
  const signedIn = requireCustomer(ctx.env, ctx.db);

  /** Creates the Razorpay order for a shop order and logs it (throws PaymentGatewayError). */
  async function openGatewayOrder(order: OrderRow): Promise<string> {
    const log = {
      orderId: order.id,
      orderNumber: order.number,
      provider: ctx.payments.name,
      source: 'api' as const,
      amount: order.total,
      currency: 'INR',
    };
    try {
      const g = await ctx.payments.createOrder({ amount: order.total, receipt: order.number });
      if (g.amount !== order.total) throw new PaymentGatewayError('gateway amount differs');
      await attachGatewayOrder(ctx.db, order.id, g.id);
      await logPayment(ctx.db, ctx.logger, {
        ...log,
        kind: 'gateway_order_created',
        gatewayOrderId: g.id,
      });
      return g.id;
    } catch (err: unknown) {
      if (err instanceof PaymentGatewayError) {
        await logPayment(ctx.db, ctx.logger, {
          ...log,
          kind: 'gateway_order_failed',
          note: err.message,
        });
      }
      throw err;
    }
  }

  const paymentFor = (order: OrderRow, gatewayOrderId: string): PaymentInit => ({
    provider: ctx.payments.name,
    keyId: ctx.payments.keyId,
    gatewayOrderId,
    amount: order.total,
    currency: 'INR',
    prefill: { name: order.customerName, email: order.email, contact: order.phone },
  });

  /** Token in ?t=, or the signed-in customer who placed it. */
  async function canOpen(req: Request, order: OrderRow): Promise<boolean> {
    const { t } = parse(orderAccessQuerySchema, req.query);
    if (await verifyOrderToken(ctx.env, order.number, t)) return true;
    const me = currentCustomer(req);
    return me !== null && order.userId === me.id;
  }

  async function loadOpenable(req: Request): Promise<OrderRow> {
    const number = parse(orderNumberSchema, req.params.number);
    const order = await findOrderByNumber(ctx.db, number);
    // Same answer for "no such order" and "not yours": numbers are guessable, orders are not.
    if (!order || !(await canOpen(req, order))) throw notFound('We couldn’t find that order.');
    return order;
  }

  r.post('/', strict, signedIn, async (req, res) => {
    const input = parse(createOrderSchema, req.body);
    const me = currentCustomer(req);
    if (!me) throw notFound();
    const settings = await ctx.settings.getCheckout();
    const { order } = await createOrder(ctx.db, settings, input, { userId: me.id }, ctx.now());

    if (input.saveAddress) {
      const a = input.shippingAddress;
      await ctx.db.insert(addresses).values({
        userId: me.id,
        name: a.name,
        phone: a.phone,
        line1: a.line1,
        line2: a.line2 ?? null,
        city: a.city,
        state: a.state,
        pincode: a.pincode,
      });
    }

    let payment: PaymentInit | null = null;
    if (order.paymentMethod === 'online') {
      try {
        payment = paymentFor(order, await openGatewayOrder(order));
      } catch (err: unknown) {
        await cancelPending(ctx.db, order.id, 'gateway_error');
        if (err instanceof PaymentGatewayError) {
          ctx.logger.error({ err: err.message, order: order.number }, 'gateway order failed');
          throw gatewayDown();
        }
        throw err;
      }
    }

    if (order.status === 'confirmed') await sendOrderConfirmation(ctx, order);

    const body: CreateOrderResponse = {
      order: {
        number: order.number,
        status: order.status,
        paymentMethod: order.paymentMethod,
        total: order.total,
      },
      accessToken: await signOrderToken(ctx.env, order.number),
      payment,
    };
    res.status(201).json(body);
  });

  /** Order number + phone → status, timeline and courier (no address or items). */
  r.post('/track', strict, async (req, res) => {
    const { number, phone } = parse(trackOrderSchema, req.body);
    const order = await findOrderByNumber(ctx.db, number);
    if (order?.phone !== phone) {
      throw notFound('We couldn’t find an order with that number and mobile number.');
    }
    res.set('Cache-Control', 'no-store');
    res.json({ order: await orderView(ctx.db, order, false) });
  });

  r.get('/:number', optionalCustomer(ctx.env, ctx.db), async (req, res) => {
    const order = await loadOpenable(req);
    res.set('Cache-Control', 'private, no-store');
    res.json({ order: await orderView(ctx.db, order, true) });
  });

  /** Restart the payment of a pending online order (the sheet was closed, or a retry). */
  r.post('/:number/pay', strict, signedIn, async (req, res) => {
    const number = parse(orderNumberSchema, req.params.number);
    const found = await findOrderByNumber(ctx.db, number);
    if (!found || found.userId !== currentCustomer(req)?.id) {
      throw notFound('We couldn’t find that order.');
    }
    const order = found;
    if (!isPayable(order, ctx.now())) {
      throw new HttpError(
        409,
        'not_payable',
        order.paymentStatus === 'paid'
          ? 'This order is already paid.'
          : 'This order can’t be paid any more. Please place it again.',
      );
    }
    let gatewayOrderId = order.gatewayOrderId;
    if (!gatewayOrderId) {
      try {
        gatewayOrderId = await openGatewayOrder(order);
      } catch (err: unknown) {
        if (err instanceof PaymentGatewayError) throw gatewayDown();
        throw err;
      }
    }
    res.json({ payment: paymentFor(order, gatewayOrderId) });
  });

  return r;
}
