import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { EnvError, parseEnv, type Env } from '../env';

/**
 * Local development reads the repo-root .env (hosted environments inject real variables, and
 * variables already set always win). Exits with a readable message when the env is invalid.
 */
export function loadEnvOrExit(): Env {
  const here = fileURLToPath(import.meta.url);
  // src/lib/load-env.ts or dist/<bundle>.js → repo root
  const root = resolve(here, /[\\/]dist[\\/]/.test(here) ? '../../../..' : '../../../../..');
  const file = resolve(root, '.env');
  if (existsSync(file)) process.loadEnvFile(file);
  try {
    return parseEnv(process.env);
  } catch (err: unknown) {
    if (err instanceof EnvError) {
      console.error(err.message);
      process.exit(1);
    }
    throw err;
  }
}
