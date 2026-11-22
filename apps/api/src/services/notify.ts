/**
 * Outgoing messages behind one interface so the provider can change (section 7).
 * - `console` (development): logs that a message was sent, with its link, never the address.
 * - `resend`: Resend's REST API (EMAIL_FROM, RESEND_API_KEY).
 * Sending never blocks a checkout or a password reset: failures are logged by the caller.
 */
import { formatINR, type Paise } from '@bb/shared';
import type { Logger } from 'pino';
import type { Env } from '../env';

export interface PasswordResetMessage {
  to: string;
  name: string;
  resetUrl: string;
}

export interface OrderConfirmationMessage {
  to: string;
  name: string;
  orderNumber: string;
  total: Paise;
  paymentMethod: 'online' | 'cod';
  /** The order page, opened with its access token. */
  orderUrl: string;
}

export interface Notifier {
  passwordReset: (message: PasswordResetMessage) => Promise<void>;
  orderConfirmation: (message: OrderConfirmationMessage) => Promise<void>;
}

export interface Email {
  to: string;
  subject: string;
  text: string;
  html: string;
}

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function layout(heading: string, lines: string[], cta: { label: string; url: string }): string {
  return `<div style="font-family:Jost,Arial,sans-serif;background:#FFF6F4;color:#4A2E24;padding:32px">
<h1 style="font-weight:300;letter-spacing:.05em;color:#9C684E">${esc(heading)}</h1>
${lines.map((l) => `<p style="font-size:15px;line-height:1.6">${esc(l)}</p>`).join('\n')}
<p><a href="${esc(cta.url)}" style="display:inline-block;background:#4A2E24;color:#FFF6F4;padding:14px 26px;border-radius:999px;text-decoration:none">${esc(cta.label)}</a></p>
<p style="font-size:12px;color:#7A4B37">blush &amp; bae</p></div>`;
}

export function passwordResetEmail(m: PasswordResetMessage): Email {
  const lines = [
    `Hi ${m.name},`,
    'Tap the button to choose a new password. The link works once and expires in 30 minutes.',
    'If you didn’t ask for this, you can ignore this email; your password stays the same.',
  ];
  return {
    to: m.to,
    subject: 'Reset your blush & bae password',
    text: `${lines.join('\n\n')}\n\n${m.resetUrl}`,
    html: layout('reset your password', lines, { label: 'choose a new password', url: m.resetUrl }),
  };
}

export function orderConfirmationEmail(m: OrderConfirmationMessage): Email {
  const lines = [
    `Hi ${m.name},`,
    m.paymentMethod === 'cod'
      ? `Your order ${m.orderNumber} is confirmed. Please keep ${formatINR(m.total)} ready to pay on delivery.`
      : `Payment of ${formatINR(m.total)} received. Your order ${m.orderNumber} is confirmed.`,
    'We’ll let you know when it ships.',
  ];
  return {
    to: m.to,
    subject: `Order ${m.orderNumber} is confirmed ♡`,
    text: `${lines.join('\n\n')}\n\n${m.orderUrl}`,
    html: layout('thank you, bae', lines, { label: 'view your order', url: m.orderUrl }),
  };
}

export type EmailSender = (email: Email) => Promise<void>;

function fromSender(send: EmailSender): Notifier {
  return {
    passwordReset: (m) => send(passwordResetEmail(m)),
    orderConfirmation: (m) => send(orderConfirmationEmail(m)),
  };
}

export function resendSender(
  apiKey: string,
  from: string,
  fetchImpl: typeof fetch = fetch,
): EmailSender {
  return async (email) => {
    const res = await fetchImpl('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        from,
        to: [email.to],
        subject: email.subject,
        text: email.text,
        html: email.html,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`Resend refused the email (HTTP ${res.status}).`);
  };
}

/** e2e: messages are kept in memory so the test hooks can read reset links. */
export const outbox: Email[] = [];
const OUTBOX_MAX = 50;

export function createNotifier(
  env: Env,
  logger: Logger,
  fetchImpl: typeof fetch = fetch,
): Notifier {
  if (env.EMAIL_PROVIDER === 'resend') {
    // env validation guarantees both are set for resend.
    return fromSender(resendSender(env.RESEND_API_KEY ?? '', env.EMAIL_FROM ?? '', fetchImpl));
  }
  return fromSender((email) => {
    // Development only: never log the address or the body.
    logger.info({ subject: email.subject, link: email.text.split('\n').pop() }, 'email (console)');
    if (env.E2E_TEST_HOOKS) {
      outbox.push(email);
      if (outbox.length > OUTBOX_MAX) outbox.shift();
    }
    return Promise.resolve();
  });
}
