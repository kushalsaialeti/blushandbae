/** Which customer sign-in methods are switched on, configured, and therefore live. */
import { effectiveAuthMethods, type AdminAuthSettingsResponse, type AuthMethod } from '@bb/shared';
import type { RequestHandler } from 'express';
import { HttpError } from '../lib/http';
import type { RouteContext } from '../routes/context';
import { otpSenderUsable } from './otp';

export async function authMethods(ctx: RouteContext): Promise<AdminAuthSettingsResponse> {
  const settings = await ctx.settings.getAuth();
  const configured = {
    emailPassword: true,
    google: ctx.google !== null,
    phoneOtp: otpSenderUsable(ctx.env, ctx.otp),
  };
  return { settings, configured, live: effectiveAuthMethods(settings, configured) };
}

const OFF_MESSAGE: Readonly<Record<AuthMethod, string>> = {
  emailPassword: 'Signing in with an email and password isn’t available. Please use another way.',
  google: 'Google sign-in isn’t available right now. Please use another way.',
  phoneOtp: 'Signing in with your mobile number isn’t available. Please use another way.',
};

/** Refuses the request (403 method_disabled) unless the sign-in method is live. */
export function requireAuthMethod(ctx: RouteContext, method: AuthMethod): RequestHandler {
  return (_req, _res, next) => {
    authMethods(ctx)
      .then(({ live }) => {
        next(live[method] ? undefined : new HttpError(403, 'method_disabled', OFF_MESSAGE[method]));
      })
      .catch(next);
  };
}
