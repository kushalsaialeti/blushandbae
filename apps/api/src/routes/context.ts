import type { Logger } from 'pino';
import type { Db } from '../db/client';
import type { Env } from '../env';
import type { RateLimits } from '../lib/rate-limit';
import type { CatalogService } from '../services/catalog';
import type { ContentService } from '../services/content';
import type { GoogleAuth } from '../services/google';
import type { OtpSender } from '../services/otp';
import type { MediaLookup } from '../services/media';
import type { Notifier } from '../services/notify';
import type { PaymentProvider } from '../services/payments';
import type { PincodeLookup } from '../services/pincode';
import type { SettingsService } from '../services/settings';

/** Everything a route needs, created once in createApp(). */
export interface RouteContext {
  env: Env;
  logger: Logger;
  db: Db;
  rateLimits: RateLimits;
  notifier: Notifier;
  settings: SettingsService;
  catalog: CatalogService;
  content: ContentService;
  /** Looks an upload up on Cloudinary (tests pass a fake). */
  mediaLookup: MediaLookup;
  payments: PaymentProvider;
  /** Google sign-in; null when GOOGLE_CLIENT_ID / SECRET aren't set. */
  google: GoogleAuth | null;
  /** Sends phone sign-in codes (WhatsApp, or the console in development). */
  otp: OtpSender;
  pincode: PincodeLookup;
  now: () => Date;
}
