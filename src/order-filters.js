// The admin endpoint returns the complete order history, including manual sales.
const storefrontDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Tehran',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

// Do not rely on a particular browser's locale separator or date part order.
function dateKey(date) {
  const { year, month, day } = Object.fromEntries(
    storefrontDate.formatToParts(date).map(({ type, value }) => [type, value]),
  );
  return `${year}-${month}-${day}`;
}

export function orderPeriod(period, now = new Date()) {
  const to = dateKey(now);
  const first = new Date(to);
  const day = new Intl.DateTimeFormat('en-US-u-ca-persian', {
    timeZone: 'Asia/Tehran',
    day: 'numeric',
  }).format(now);
  const daysBack = { today: 0, week: 6, month: Number(day) - 1 }[period];
  first.setUTCDate(first.getUTCDate() - daysBack);
  return { from: first.toISOString().slice(0, 10), to };
}

function digits(text) {
  return String(text).replace(/[۰-۹٠-٩]/g, (digit) => digit.charCodeAt(0) % 16);
}

function searchKey(value) {
  return digits(value)
    .toLowerCase()
    .replace(/ك/g, 'ک')
    .replace(/[يى]/g, 'ی')
    .replace(/[\s\u200c-\u200f\u064b-\u065fـ-]/g, '');
}

function amount(text) {
  if (!text) return null;
  const value = digits(text).replace(/[٬,\s]/g, '');
  return /^\d+$/.test(value) && Number.isSafeInteger(Number(value)) ? Number(value) : NaN;
}

export function filterError({ from, to, min, max }) {
  if (from && to && from > to) return 'تاریخ شروع باید قبل از تاریخ پایان یا برابر با آن باشد.';
  const low = amount(min),
    high = amount(max);
  if (Number.isNaN(low) || Number.isNaN(high)) return 'مبلغ را به تومان و با عدد صحیح و غیرمنفی وارد کن.';
  if (low !== null && high !== null && low > high) return 'حداقل مبلغ نمی‌تواند بیشتر از حداکثر مبلغ باشد.';
  return '';
}

export const itemKey = (item) => item.productId || `manual:${item.name}`;

function matchesPayment(order, payment) {
  const paid = order.paymentStatus === 'paid';
  const latest = order.payments?.[0]?.status;
  switch (payment) {
    case 'paid':
      return paid;
    case 'unpaid':
      return !paid;
    case 'pending':
      return !paid && ['creating', 'pending', 'uncertain', 'verifying'].includes(latest);
    case 'failed':
      return !paid && latest === 'failed';
    case 'attention':
      return order.refundRequired || order.status === 'paid_stock_issue';
    default:
      return true;
  }
}

function matchesQuery(order, query) {
  const { customer, source } = order;
  return [
    order.id,
    customer.name,
    customer.phone,
    customer.address?.province,
    customer.address?.city,
    order.trackingCode,
    order.paymentReference,
    source?.externalReference,
    ...(order.payments || []).map((p) => p.reference),
    ...order.items.flatMap((item) => [item.name, item.sku, item.productId]),
  ].some((value) => value && searchKey(value).includes(query));
}

const orderTime = (order) => order.orderDate || order.createdAt;

export function filterOrders(orders, filters) {
  const { status, payment, channel, kind, product, from, to, sort } = filters;
  const query = searchKey(filters.query || ''),
    min = amount(filters.min),
    max = amount(filters.max);
  const matches = orders.filter((order) => {
    if (status && order.status !== status) return false;
    if (channel && channel !== (order.source?.channel || 'website')) return false;
    if (!matchesPayment(order, payment)) return false;
    if (product && !order.items.some((item) => itemKey(item) === product)) return false;
    if (kind) {
      const custom = order.items.some((item) => item.custom);
      if (kind === 'ready' && custom) return false;
      if (kind === 'custom' && !custom) return false;
      if (
        kind === 'review' &&
        (!custom ||
          order.productionApproved ||
          !['pending_review', 'awaiting_payment', 'paid'].includes(order.status))
      )
        return false;
    }
    if (from || to) {
      const day = dateKey(new Date(orderTime(order)));
      if ((from && day < from) || (to && day > to)) return false;
    }
    if (min !== null || max !== null) {
      const total = order.totals.finalTotal;
      if (total == null || (min !== null && total < min) || (max !== null && total > max)) return false;
    }
    return !query || matchesQuery(order, query);
  });
  return matches.sort((a, b) => {
    if (sort === 'highest' || sort === 'lowest') {
      const left = a.totals.finalTotal,
        right = b.totals.finalTotal;
      if (left == null && right != null) return 1;
      if (right == null && left != null) return -1;
      if (left !== right) return sort === 'highest' ? right - left : left - right;
    }
    const diff = Date.parse(orderTime(b)) - Date.parse(orderTime(a));
    return sort === 'oldest' ? -diff : diff;
  });
}
