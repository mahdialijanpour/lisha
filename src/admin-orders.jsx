import React, { useMemo, useState } from 'react';
import { ChevronDown, RefreshCw, Search, ShoppingBag, SlidersHorizontal, X } from 'lucide-react';
import { statusNames } from './commerce-ui';
import { fa } from './data';
import { filterError, filterOrders, itemKey, orderPeriod } from './order-filters';
import './admin-orders.css';

const initial = {
  query: '',
  status: '',
  channel: '',
  payment: '',
  product: '',
  kind: '',
  from: '',
  to: '',
  min: '',
  max: '',
  sort: 'newest',
};
const channels = {
  website: 'سایت',
  instagram: 'اینستاگرام',
  in_person: 'حضوری',
  phone: 'تلفنی',
  other: 'سایر',
};
const payments = {
  paid: 'پرداخت‌شده',
  unpaid: 'پرداخت‌نشده',
  pending: 'در انتظار نتیجهٔ درگاه',
  failed: 'آخرین پرداخت ناموفق',
  attention: 'نیازمند پیگیری وجه یا موجودی',
};
const kinds = { ready: 'فقط محصولات آماده', custom: 'شامل چاپ دلخواه', review: 'در انتظار تأیید چاپ' };
const periods = { today: 'امروز', week: '۷ روز اخیر', month: 'این ماه شمسی' };
const statuses = Object.entries(statusNames).filter(([id]) => id !== 'pending_print_review');

function options(labels) {
  return Object.entries(labels).map(([id, label]) => (
    <option key={id} value={id}>
      {label}
    </option>
  ));
}

export function AdminOrders({ orders, busy, refresh, renderOrder }) {
  const [expanded, setExpanded] = useState(false);
  const [filters, setFilters] = useState(initial);
  const error = filterError(filters);
  const results = useMemo(() => (error ? [] : filterOrders(orders, filters)), [orders, filters, error]);
  // Use purchase-time names, including archived products and sales outside the catalogue.
  const products = useMemo(() => {
    const names = new Map();
    for (const order of orders) {
      for (const item of order.items) {
        const key = itemKey(item);
        if (!names.has(key)) names.set(key, item.name);
      }
    }
    return [...names].sort((a, b) => a[1].localeCompare(b[1], 'fa'));
  }, [orders]);
  const count = ['channel', 'payment', 'kind', 'product', 'min', 'max', 'from', 'to'].filter(
    (field) => filters[field],
  ).length;
  const changed = count || filters.query || filters.status || filters.sort !== initial.sort;
  const update = (patch) => setFilters((current) => ({ ...current, ...patch }));
  const field = (name) => ({ value: filters[name], onChange: (e) => update({ [name]: e.target.value }) });

  return (
    <>
      <section className="admin-order-filters" aria-label="فیلتر سفارش‌ها">
        <div className="order-filter-bar">
          <label className="order-search">
            <Search size={17} aria-hidden="true" />
            <input
              type="search"
              aria-label="جستجوی سفارش"
              placeholder="کد، نام، موبایل، محصول یا کد پیگیری…"
              {...field('query')}
            />
          </label>
          <select aria-label="فیلتر وضعیت سفارش" {...field('status')}>
            <option value="">همهٔ وضعیت‌ها</option>
            {statuses.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="order-filter-toggle"
            aria-expanded={expanded}
            aria-controls="advanced-order-filters"
            onClick={() => setExpanded((open) => !open)}
          >
            <SlidersHorizontal size={17} /> فیلتر پیشرفته
            {count > 0 && <b>{fa(count)}</b>}
            <ChevronDown size={16} />
          </button>
          <button
            type="button"
            className="order-reload"
            disabled={busy}
            onClick={refresh}
            aria-label="تازه‌سازی سفارش‌ها"
            title="تازه‌سازی سفارش‌ها"
          >
            <RefreshCw size={17} />
          </button>
        </div>
        <div id="advanced-order-filters" hidden={!expanded}>
          <div className="order-filter-grid">
            <label>
              کانال فروش
              <select {...field('channel')}>
                <option value="">همهٔ کانال‌ها</option>
                {options(channels)}
              </select>
            </label>
            <label>
              وضعیت پرداخت
              <select {...field('payment')}>
                <option value="">همهٔ پرداخت‌ها</option>
                {options(payments)}
              </select>
            </label>
            <label>
              نوع سفارش
              <select {...field('kind')}>
                <option value="">همهٔ سفارش‌ها</option>
                {options(kinds)}
              </select>
            </label>
            <label>
              محصول
              <select {...field('product')}>
                <option value="">همهٔ محصولات</option>
                {products.map(([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              از تاریخ (میلادی)
              <input type="date" dir="ltr" {...field('from')} />
            </label>
            <label>
              تا تاریخ (میلادی)
              <input type="date" dir="ltr" {...field('to')} />
            </label>
            <label>
              حداقل مبلغ (تومان)
              <input inputMode="numeric" placeholder="بدون محدودیت" {...field('min')} />
            </label>
            <label>
              حداکثر مبلغ (تومان)
              <input inputMode="numeric" placeholder="بدون محدودیت" {...field('max')} />
            </label>
          </div>
          <div className="order-periods">
            <span>تاریخ سفارش به وقت تهران</span>
            {Object.entries(periods).map(([key, label]) => (
              <button type="button" key={key} onClick={() => update(orderPeriod(key))}>
                {label}
              </button>
            ))}
            {(filters.from || filters.to) && (
              <button type="button" onClick={() => update({ from: '', to: '' })}>
                همهٔ تاریخ‌ها
              </button>
            )}
          </div>
        </div>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <div className="order-filter-footer">
          <span role="status">
            {!error && !busy && (
              <>
                <strong>{fa(results.length)}</strong> از {fa(orders.length)} سفارش
              </>
            )}
          </span>
          {changed && (
            <button type="button" onClick={() => setFilters(initial)}>
              <X size={15} />
              پاک کردن فیلترها
            </button>
          )}
          <select aria-label="مرتب‌سازی سفارش‌ها" {...field('sort')}>
            <option value="newest">جدیدترین</option>
            <option value="oldest">قدیمی‌ترین</option>
            <option value="highest">بیشترین مبلغ</option>
            <option value="lowest">کمترین مبلغ</option>
          </select>
        </div>
      </section>
      {!busy && !results.length && !error && (
        <div className="commerce-card empty">
          <ShoppingBag />
          <p>{orders.length ? 'سفارشی با این مشخصات پیدا نشد.' : 'هنوز سفارشی ثبت نشده است.'}</p>
        </div>
      )}
      {results.map(renderOrder)}
    </>
  );
}
