import test from 'node:test';
import assert from 'node:assert/strict';
import { printTicket } from '../server/print-ticket.mjs';

function ticket(line) {
  const order = {
    id: 'TEST',
    customer: { address: { street: 'نشانی' } },
    status: 'pending_manual_payment',
    items: [{ name: 'کالا', qty: 1, unitPrice: 1, ...line }],
    totals: { baseProducts: 1, printingSurcharge: 0, shipping: 0, finalTotal: 1 },
  };
  return printTicket(order);
}

test('ordinary and manual orders make no claims about printing or missing data', () => {
  for (const line of [{}, { sku: 'EXTERNAL', color: { name: '—' }, size: '—' }]) {
    const html = ticket(line);
    assert.match(html, /برگهٔ سفارش/);
    assert.doesNotMatch(html, /چاپ|مجوز تولید|EXTERNAL|کدپستی|undefined/);
  }
});

test('ready print information follows the purchased item snapshot', () => {
  const includedPrint = { widthCm: 12, heightCm: 18, includedInPrice: true };
  assert.match(ticket({ includedPrint }), /کادر 12 × 18 سانتی‌متر/);
  assert.doesNotMatch(ticket({ includedPrint: { ...includedPrint, includedInPrice: false } }), /چاپ/);
});

test('custom orders use recorded offsets and size information only', () => {
  const placement = { widthCm: 10, heightCm: 10, fileName: 'art.png', centerOffsetCm: null };
  const custom = {
    sizeGuide: '<راهنما>',
    model: { name: 'لباس', sku: 'SKU42' },
    color: { name: 'سبز', hex: '#00ff00' },
    placements: [placement],
  };
  const html = ticket({ custom });
  assert.match(html, /عرض تصویر 10 × ارتفاع 10/);
  assert.match(html, /فاصله از مبدأ باید پیش از تولید تأیید شود/);
  assert.match(html, /&lt;راهنما&gt;/);
  assert.match(html, /SKU42/);
  assert.match(html, /#00ff00/);
  assert.doesNotMatch(html, /عرض سینه|undefined|<راهنما>/);
  placement.centerOffsetCm = { x: 0, y: 8 };
  assert.match(ticket({ custom }), /x: 0 cm · y: 8 cm/);
});
