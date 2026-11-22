/**
 * Outgoing messages behind one interface so the provider can change (section 7).
 * `console` (development) prints the message without the recipient's address; the Resend
 * provider is added in Phase 6 with order confirmations.
 */
import type { Logger } from 'pino';
import type { Env } from '../env';

export interface PasswordResetMessage {
  to: string;
  name: string;
  resetUrl: string;
}

export interface Notifier {
  passwordReset: (message: PasswordResetMessage) => Promise<void>;
}

export function createNotifier(env: Env, logger: Logger): Notifier {
  if (env.EMAIL_PROVIDER === 'resend') {
    // Phase 6 wires the Resend client here; until then fail loudly rather than pretend to send.
    return {
      passwordReset: () =>
        Promise.reject(new Error('EMAIL_PROVIDER=resend is not available until Phase 6.')),
    };
  }
  return {
    passwordReset: (message) => {
      // Development only: never log the email address.
      logger.info({ resetUrl: message.resetUrl }, 'email (console provider): password reset');
      return Promise.resolve();
    },
  };
}
