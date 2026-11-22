import { pino, type Logger } from 'pino';
import type { Env } from '../env';

/** Structured JSON logs. Never log personal data (emails, phones, addresses) or secrets. */
export function createLogger(env: Pick<Env, 'LOG_LEVEL' | 'NODE_ENV'>): Logger {
  return pino({
    level: env.NODE_ENV === 'test' ? 'silent' : env.LOG_LEVEL,
    base: { service: 'bb-api' },
    redact: {
      paths: [
        'req.headers.cookie',
        'req.headers.authorization',
        '*.password',
        '*.email',
        '*.phone',
      ],
      censor: '[redacted]',
    },
  });
}
