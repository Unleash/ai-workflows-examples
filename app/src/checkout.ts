import { FLAGS, type Flags } from './flags.ts';

export type OrderLine = { sku: string; unitPrice: number; quantity: number };
export type Order = { userId: string; lines: OrderLine[] };
export type Receipt = { total: number; pricing: 'standard' | 'volume-discount' };

const VOLUME_THRESHOLD = 3;
const VOLUME_DISCOUNT = 0.1;

const round = (amount: number) => Math.round(amount * 100) / 100;

function standardPricing(order: Order): Receipt {
  const total = order.lines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0);
  return { total: round(total), pricing: 'standard' };
}

/** New behaviour, behind `checkout-new-pricing`: 10% off any line of three or more. */
function volumeDiscountPricing(order: Order): Receipt {
  const total = order.lines.reduce((sum, line) => {
    const lineTotal = line.unitPrice * line.quantity;
    return sum + (line.quantity >= VOLUME_THRESHOLD ? lineTotal * (1 - VOLUME_DISCOUNT) : lineTotal);
  }, 0);
  return { total: round(total), pricing: 'volume-discount' };
}

export function checkout(order: Order, flags: Flags): Receipt {
  if (!flags.isEnabled(FLAGS.checkoutNewPricing, { userId: order.userId })) return standardPricing(order);

  return volumeDiscountPricing(order);
}
