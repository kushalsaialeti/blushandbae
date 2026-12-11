/**
 * Customer sign-in methods (owner request 2026-12-10). The owner switches each method on or off
 * in admin → settings; a method also needs its server configuration (Google client, OTP sender)
 * before shoppers see it. Schemas live in schemas.ts (one validation source).
 */
import type { SessionUser } from './account';

export const AUTH_METHODS = ['emailPassword', 'google', 'phoneOtp'] as const;
export type AuthMethod = (typeof AUTH_METHODS)[number];

export type AuthSettings = Record<AuthMethod, boolean>;

/** Launch defaults: Google sign-in only (owner decision 2026-12-10). */
export const DEFAULT_AUTH_SETTINGS: AuthSettings = {
  emailPassword: false,
  google: true,
  phoneOtp: false,
};

export const AUTH_METHOD_LABELS: Readonly<Record<AuthMethod, string>> = {
  emailPassword: 'email and password',
  google: 'Google (Gmail)',
  phoneOtp: 'mobile number with a one-time code',
};

/**
 * The methods shoppers can use right now: switched on and configured. If that leaves nothing
 * (e.g. Google is on but its keys aren't set yet), email and password stays available so nobody
 * is locked out of the shop.
 */
export function effectiveAuthMethods(
  settings: AuthSettings,
  configured: AuthSettings,
): AuthSettings {
  const live: AuthSettings = {
    emailPassword: settings.emailPassword && configured.emailPassword,
    google: settings.google && configured.google,
    phoneOtp: settings.phoneOtp && configured.phoneOtp,
  };
  if (!live.emailPassword && !live.google && !live.phoneOtp) live.emailPassword = true;
  return live;
}

/** GET /api/auth/methods */
export interface AuthMethodsResponse {
  methods: AuthSettings;
}

/** GET/PUT /api/admin/settings/auth */
export interface AdminAuthSettingsResponse {
  settings: AuthSettings;
  /** Whether the server has what each method needs (keys, message sender). */
  configured: AuthSettings;
  /** What shoppers see right now. */
  live: AuthSettings;
}

// ---------- one-time codes (phone sign-in) ----------

export const OTP_LENGTH = 6;
/** A code works for 10 minutes. */
export const OTP_TTL_S = 10 * 60;
/** A new code can be asked for after 30 seconds. */
export const OTP_RESEND_S = 30;
/** Wrong guesses allowed per code before it stops working. */
export const OTP_MAX_ATTEMPTS = 5;

export interface OtpRequestResponse {
  ok: true;
  expiresIn: number;
  resendIn: number;
}

export type OtpVerifyResponse =
  | { status: 'signed_in'; user: SessionUser }
  /** The number is verified but has no account yet: ask for name and email next. */
  | { status: 'needs_details' };

// ---------- Google ----------

/** `/login?error=<code>` after the Google round trip. */
export const GOOGLE_SIGN_IN_ERRORS: Readonly<Record<string, string>> = {
  google_unavailable: 'Google sign-in isn’t available right now. Please try another way.',
  google_cancelled: 'Google sign-in was cancelled. You can try again whenever you’re ready.',
  google_failed: 'We couldn’t sign you in with Google. Please try again.',
  google_unverified: 'Your Google email isn’t verified yet. Verify it with Google and try again.',
  account_unavailable:
    'This email can’t be used to sign in to the shop. Please contact us if you need help.',
};
