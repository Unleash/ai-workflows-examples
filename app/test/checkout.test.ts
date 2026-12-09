import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.ts';
import { checkout, type Order } from '../src/checkout.ts';
import { allFlagsOff, FLAGS, type FlagName, type Flags } from '../src/flags.ts';

const order: Order = {
  userId: 'user-1',
  lines: [
    { sku: 'beans', unitPrice: 10, quantity: 3 },
    { sku: 'filter', unitPrice: 4.5, quantity: 1 },
  ],
};

/** Flags for a test: exactly the listed ones are on. */
function flagsWith(on: FlagName[]): Flags {
  return { ...allFlagsOff, isEnabled: (flag) => on.includes(flag) };
}

describe('checkout pricing', () => {
  it('charges the standard price when the new pricing flag is off', () => {
    expect(checkout(order, flagsWith([]))).toEqual({ total: 34.5, pricing: 'standard' });
  });

  it('charges the standard price when Unleash is not configured', () => {
    expect(checkout(order, allFlagsOff)).toEqual({ total: 34.5, pricing: 'standard' });
  });

  it('takes 10% off lines of three or more when the new pricing flag is on', () => {
    expect(checkout(order, flagsWith([FLAGS.checkoutNewPricing]))).toEqual({ total: 31.5, pricing: 'volume-discount' });
  });
});

describe('POST /checkout', () => {
  let close: (() => void) | undefined;
  afterEach(() => close?.());

  async function post(flags: Flags, body: unknown) {
    const server = createApp(flags).listen(0);
    close = () => server.close();
    const { port } = server.address() as AddressInfo;
    return fetch(`http://localhost:${port}/checkout`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  }

  it('returns the receipt', async () => {
    const res = await post(flagsWith([]), order);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ total: 34.5, pricing: 'standard' });
  });

  it('rejects a body that is not an order', async () => {
    const res = await post(flagsWith([]), { userId: 'user-1' });
    expect(res.status).toBe(400);
  });
});
