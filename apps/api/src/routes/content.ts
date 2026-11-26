/** Public website content (/api/content): every block, defaults filled in. */
import { Router } from 'express';
import { publicCache } from '../lib/http';
import type { RouteContext } from './context';

export function contentRouter(ctx: RouteContext): Router {
  const r = Router();
  r.get('/', publicCache(30), async (_req, res) => {
    res.json({ content: await ctx.content.getAll() });
  });
  return r;
}
