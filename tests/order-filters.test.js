import test from 'node:test';
import assert from 'node:assert/strict';
import { filterOrders, filterError, orderPeriod, itemKey } from '../src/order-filters.js';

const mug = { productId: 'mug', sku: 'MUG-01', name: 'ماگ گل' };
const manual = { productId: null, name: 'کیف دست‌دوز' };
const website = {
  id: 'LC-ABC12',
  customer: { name: 'علی کریمی', phone: '09123456789' },
  createdAt: '2025-03-20T20:30:00Z',
  status: 'awaiting_payment',
  paymentStatus: 'not_paid',
  payments: [{ status: 'failed' }],
  items: [mug, { name: 'هودی', custom: {} }],
  totals: { finalTotal: 5200000 },
};
const external = {
  ...website,
  id: 'LC-EXTERNAL',
  createdAt: '2025-04-04T00:00:00Z',
  orderDate: '2025-03-20T08:30:00Z',
  source: { type: 'external', channel: 'instagram', externalReference: 'INV-23' },
  items: [manual],
  trackingCode: '1111',
  paymentReference: '4242',
  status: 'shipped',
  paymentStatus: 'paid',
  payments: [],
  totals: { finalTotal: 250000 },
};
const review = {
  ...website,
  id: 'LC-REVIEW',
  createdAt: '2025-03-22T00:00:00Z',
  items: [mug],
  payments: [],
  status: 'pending_review',
  totals: { finalTotal: null },
};
const orders = [website, external, review];

test('admin search normalizes Persian/Arabic digits, spelling, SKU and references', () => {
  for (const query of ['lcabc۱۲', '٠٩١٢ ٣٤٥ ٦٧٨٩', 'علي كريمي', 'mug01']) {
    assert.deepEqual(filterOrders(orders, { query, status: 'awaiting_payment' }), [website]);
  }
  for (const query of ['INV۲۳', 'کیف دستدوز', '۱۱۱۱', '۴۲۴۲']) {
    assert.deepEqual(filterOrders(orders, { query }), [external]);
  }
});

test('manual sales use purchase date and the range includes both Tehran calendar dates', () => {
  assert.deepEqual(filterOrders(orders, { from: '2025-03-20', to: '2025-03-21' }), [website, external]);
  assert.deepEqual(filterOrders(orders, { to: '2025-03-20' }), [external]);
  const now = new Date('2025-03-20T20:30:00Z');
  assert.deepEqual(orderPeriod('today', now), { from: '2025-03-21', to: '2025-03-21' });
  assert.deepEqual(orderPeriod('month', now), { from: '2025-03-21', to: '2025-03-21' });
  assert.deepEqual(orderPeriod('week', now), { from: '2025-03-15', to: '2025-03-21' });
});

test('channel, item, print, payment and order filters can be combined', () => {
  assert.deepEqual(
    filterOrders(orders, {
      channel: 'instagram',
      payment: 'paid',
      product: itemKey(manual),
      kind: 'ready',
    }),
    [external],
  );
  assert.deepEqual(
    filterOrders(orders, {
      channel: 'website',
      payment: 'failed',
      product: 'mug',
      kind: 'review',
      status: 'awaiting_payment',
    }),
    [website],
  );
  assert.deepEqual(filterOrders(orders, { payment: 'unpaid', kind: 'ready' }), [review]);
  assert.deepEqual(filterOrders(orders, { kind: 'custom', product: itemKey(manual) }), []);
  const uncertain = { ...website, payments: [{ status: 'uncertain' }, { status: 'failed' }] };
  assert.deepEqual(filterOrders([uncertain], { payment: 'failed' }), []);
  assert.deepEqual(filterOrders([uncertain], { payment: 'pending' }), [uncertain]);
  const refund = { ...external, refundRequired: true };
  assert.deepEqual(filterOrders([website, refund], { payment: 'attention' }), [refund]);
});

test('inclusive prices exclude unquoted totals, sort them last and reject invalid ranges', () => {
  assert.deepEqual(filterOrders(orders, { min: '۵٬۲۰۰٬۰۰۰', max: '5,200,000' }), [website]);
  assert.deepEqual(filterOrders(orders, { min: '۰' }), [website, external]);
  assert.deepEqual(filterOrders(orders, { sort: 'highest' }), [website, external, review]);
  assert.deepEqual(filterOrders(orders, { sort: 'lowest' }), [external, website, review]);
  assert.deepEqual(filterOrders(orders, { sort: 'oldest' }), [external, website, review]);
  assert.deepEqual(orders, [website, external, review]);
  assert.ok(filterError({ min: '۴۰۰', max: '۲۰۰' }));
  assert.ok(filterError({ min: '-1' }));
  assert.ok(filterError({ from: '2025-03-20', to: '2025-03-10' }));
  assert.equal(filterError({ min: '۰', max: '۵۰٬۰۰۰' }), '');
});
