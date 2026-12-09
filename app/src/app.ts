import express, { type Express } from 'express';
import { fileURLToPath } from 'node:url';
import { checkout, type Order } from './checkout.ts';
import type { Flags } from './flags.ts';

/** The shop's page: static files. It never reads flags; anything flag-dependent it gets from a route below. */
const shopDirectory = fileURLToPath(new URL('../shop', import.meta.url));

function isOrder(body: unknown): body is Order {
  const order = body as Partial<Order> | null;
  return (
    typeof order?.userId === 'string' &&
    Array.isArray(order.lines) &&
    order.lines.every((l) => typeof l?.sku === 'string' && Number.isFinite(l.unitPrice) && Number.isInteger(l.quantity) && l.quantity > 0)
  );
}

export function createApp(flags: Flags): Express {
  const app = express();
  app.use(express.json());
  app.use(express.static(shopDirectory));

  app.get('/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/checkout', (req, res) => {
    if (!isOrder(req.body)) {
      res.status(400).json({ error: 'Expected { userId, lines: [{ sku, unitPrice, quantity }] }' });
      return;
    }
    res.json(checkout(req.body, flags));
  });

  return app;
}
