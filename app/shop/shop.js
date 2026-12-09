// The shop's page. It never reads feature flags itself: anything that depends on a flag comes from
// the service, which decides. The receipt below is an example: the page shows whatever POST /checkout returns.

const $ = (id) => document.getElementById(id);

function h(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === false || value == null) continue;
    if (key === 'class') node.className = value;
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value === true ? '' : value);
  }
  node.append(...children.flat().filter((child) => child != null && child !== false));
  return node;
}

const money = (amount) => new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'EUR' }).format(amount);
const label = (key) => key.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[-_]/g, ' ').replace(/^./, (c) => c.toUpperCase());

const SHOPPER = 'demo-shopper';

const PRODUCTS = [
  { sku: 'beans-ethiopia', name: 'Guji Natural', note: 'Ethiopia · blueberry, jasmine', price: 14.5, art: 'bag', tone: 'berry' },
  { sku: 'beans-colombia', name: 'La Esperanza', note: 'Colombia · caramel, red apple', price: 13, art: 'bag', tone: 'amber' },
  { sku: 'beans-decaf', name: 'Evening Decaf', note: 'Mexico · cocoa, hazelnut', price: 12.5, art: 'bag', tone: 'moss' },
  { sku: 'kettle', name: 'Pour-over kettle', note: '0.9 l, gooseneck', price: 64, art: 'kettle', tone: 'slate' },
  { sku: 'dripper', name: 'Ceramic dripper', note: 'Fits one to two cups', price: 28, art: 'dripper', tone: 'sand' },
  { sku: 'filters', name: 'Paper filters', note: 'Pack of 100', price: 6.5, art: 'filters', tone: 'cream' },
  { sku: 'mug', name: 'Stoneware mug', note: '300 ml, hand glazed', price: 19, art: 'mug', tone: 'clay' },
  { sku: 'grinder', name: 'Hand grinder', note: 'Steel burrs, 30 settings', price: 89, art: 'grinder', tone: 'ink' },
];

// Line drawings for the product tiles, drawn in an 80 by 80 box.
const ART = {
  bag: '<path d="M22 20h36l4 44H18l4-44Z"/><path d="M22 20c2-6 6-8 9-8h18c3 0 7 2 9 8"/><path d="M32 40h16M34 47h12"/>',
  kettle: '<path d="M24 34h28v22a6 6 0 0 1-6 6H30a6 6 0 0 1-6-6V34Z"/><path d="M52 40c8 0 12-6 14-16"/><path d="M24 38c-8 0-8 16 0 16"/><path d="M30 34c0-6 16-6 16 0"/>',
  dripper: '<path d="M18 26h44L48 50H32L18 26Z"/><path d="M30 50h20v6H30z"/><path d="M26 62h28"/>',
  filters: '<path d="M20 24h40L48 58H32L20 24Z"/><path d="M26 30h28M29 38h22M32 46h16"/>',
  mug: '<path d="M22 26h30v26a8 8 0 0 1-8 8H30a8 8 0 0 1-8-8V26Z"/><path d="M52 32h4a7 7 0 0 1 0 14h-4"/><path d="M30 18c0-3 4-3 4-6M40 18c0-3 4-3 4-6"/>',
  grinder: '<path d="M28 30h24v30H28z"/><path d="M32 30v-8h16v8"/><path d="M40 22v-6h14"/><circle cx="56" cy="16" r="3"/><path d="M28 44h24"/>',
};

/** Everything that can be put in the basket, by sku. */
const catalog = new Map(PRODUCTS.map((product) => [product.sku, product]));

const cart = new Map([
  ['beans-ethiopia', 3],
  ['filters', 1],
  ['mug', 1],
]);

function productCard(product) {
  const art = h('div', { class: `art tone-${product.tone}` });
  art.innerHTML = `<svg viewBox="0 0 80 80" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${ART[product.art] ?? ART.bag}</svg>`;
  return h(
    'article',
    { class: 'card' },
    art,
    h('div', { class: 'card-body' }, h('h3', {}, product.name), h('p', {}, product.note)),
    h('div', { class: 'card-foot' }, h('span', { class: 'price' }, money(product.price)), h('button', { type: 'button', class: 'add', onclick: () => change(product.sku, 1), 'aria-label': `Add ${product.name}` }, 'Add')),
  );
}

function renderProducts() {
  $('products').replaceChildren(...PRODUCTS.map(productCard));
}

function change(sku, by) {
  const next = (cart.get(sku) ?? 0) + by;
  if (next <= 0) cart.delete(sku);
  else cart.set(sku, next);
  renderCart();
}

function renderCart() {
  const lines = [...cart].filter(([sku]) => catalog.has(sku)).map(([sku, quantity]) => ({ product: catalog.get(sku), quantity }));
  $('empty').hidden = lines.length > 0;
  $('lines').replaceChildren(
    ...lines.map(({ product, quantity }) =>
      h(
        'li',
        {},
        h('div', { class: 'line-name' }, h('strong', {}, product.name), h('span', {}, money(product.price))),
        h(
          'div',
          { class: 'stepper' },
          h('button', { type: 'button', onclick: () => change(product.sku, -1), 'aria-label': `One fewer ${product.name}` }, '−'),
          h('span', {}, String(quantity)),
          h('button', { type: 'button', onclick: () => change(product.sku, 1), 'aria-label': `One more ${product.name}` }, '+'),
        ),
      ),
    ),
  );
  refreshReceipt();
}

let receiptRequest = 0;

/** Asks the service for the receipt and shows every field it returns, so new fields appear without a change here. */
async function refreshReceipt() {
  const lines = [...cart].filter(([sku]) => catalog.has(sku)).map(([sku, quantity]) => ({ sku, quantity, unitPrice: catalog.get(sku).price }));
  const box = $('receipt');
  if (!lines.length) {
    box.replaceChildren();
    $('pay-total').textContent = '';
    return;
  }
  const subtotal = lines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0);
  const mine = ++receiptRequest;
  try {
    const res = await fetch('/checkout', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ userId: SHOPPER, lines }) });
    const receipt = await res.json();
    if (mine !== receiptRequest) return;
    if (!res.ok) throw new Error(receipt.error ?? 'The checkout service refused the order');
    const { total, pricing, ...extras } = receipt;
    const rows = [h('div', { class: 'row' }, h('span', {}, 'Subtotal'), h('span', {}, money(subtotal)))];
    for (const [key, value] of Object.entries(extras)) {
      rows.push(h('div', { class: 'row extra' }, h('span', {}, label(key)), h('span', {}, typeof value === 'number' ? money(value) : String(value))));
    }
    if (total < subtotal - 0.004) rows.push(h('div', { class: 'row saving' }, h('span', {}, 'You save'), h('span', {}, money(subtotal - total))));
    rows.push(h('div', { class: 'row total' }, h('span', {}, 'Total'), h('span', {}, money(total))));
    if (pricing) rows.push(h('div', { class: 'row meta' }, h('span', {}, 'Pricing'), h('span', { class: `badge ${pricing === 'standard' ? '' : 'badge-new'}` }, pricing)));
    box.replaceChildren(...rows);
    $('pay-total').textContent = money(total);
  } catch (error) {
    if (mine !== receiptRequest) return;
    box.replaceChildren(h('p', { class: 'receipt-wait' }, error.message));
  }
}

renderProducts();
renderCart();
