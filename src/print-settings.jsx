import { useState } from 'react';
import { Save, Settings } from 'lucide-react';
import { models, slots, slotIds, parts } from '../shared/print-spec';
import { rateKeys } from '../shared/pricing';
import { money, fa } from './data';
import { trpc } from './trpc';
import {SkeletonMark} from './loading-state';

const frame = slots['front.center'];
const labels = {
  ratePerCm2: 'هر سانتی‌متر مربع',
  mainPrint: 'چاپ اصلی جلو یا پشت',
  smallPrint: 'طرح تا ۱۰ سانتی‌متر',
  hoodPrint: 'هر سمت کلاه',
};

function PlacementOffsets({ offsets, change }) {
  const [kind, setKind] = useState(Object.keys(models)[0]);
  function update(id, axis, raw) {
    const points = { ...offsets[kind] };
    const point = { ...points[id] };
    if (raw === '') delete point[axis];
    else point[axis] = Number(raw);
    if (Object.keys(point).length) points[id] = point;
    else delete points[id];
    change({ ...offsets, [kind]: points });
  }
  return (
    <details className="print-offsets">
      <summary>فاصلهٔ مرکز طرح از درز لباس (اختیاری)</summary>
      <p className="muted">
        فاصله‌های تأییدشدهٔ چاپخانه را به سانتی‌متر وارد کن. جهت مثبت افقی به چپ پوشنده و جهت مثبت عمودی به
        پایین لباس است. اگر هر دو فیلد خالی بمانند، فاصله روی برگهٔ چاپ نیازمند تأیید خواهد بود. این اندازه‌ها
        برای چاپخانه‌اند و عکس پیش‌نمایش تقریبی است.
      </p>
      <label>
        الگوی لباس
        <select value={kind} onChange={(e) => setKind(e.target.value)}>
          {Object.entries(models).map(([id, model]) => (
            <option key={id} value={id}>
              {model.name}
            </option>
          ))}
        </select>
      </label>
      {slotIds(kind).map((id) => {
        const slot = slots[id];
        const label = parts[slot.part] + ' · ' + slot.name;
        return (
          <div key={id} className="print-offset-row">
            <div>
              {label}
              <small>{slot.anchor}</small>
            </div>
            {['x', 'y'].map((axis) => {
              const name = axis === 'x' ? 'افقی' : 'عمودی';
              return (
                <label key={axis}>
                  {name}
                  <input
                    aria-label={label + '، فاصلهٔ ' + name}
                    type="number"
                    step=".01"
                    min="-250"
                    max="250"
                    dir="ltr"
                    value={offsets[kind]?.[id]?.[axis] ?? ''}
                    onChange={(e) => update(id, axis, e.target.value)}
                  />
                </label>
              );
            })}
          </div>
        );
      })}
    </details>
  );
}

export function PrintPricingSettings({ pricing, onSaved }) {
  const [value, setValue] = useState(pricing || { version: 0, mode: 'area' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const update = (key, next) => setValue((v) => ({ ...v, [key]: next }));
  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      for (const [kind, offsets] of Object.entries(value.offsets || {})) {
        for (const [id, point] of Object.entries(offsets)) {
          if (point.x == null || point.y == null) {
            throw Error('هر دو فاصله را برای ' + models[kind].name + '، ' + slots[id].name + ' وارد کن.');
          }
        }
      }
      await trpc.admin.saveSettings.mutate({ pricing: value });
      await onSaved();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="commerce-card print-pricing-settings" onSubmit={save}>
      <span className="commerce-icon">
        <Settings />
      </span>
      <h2>تعرفهٔ چاپ دلخواه</h2>
      {!pricing && (
        <p className="notice">
          برای فعال شدن چاپ دلخواه، تعرفه را ذخیره کن و یک لباس خام با تنوع فعال منتشر کن.
        </p>
      )}
      <label>
        روش محاسبه
        <select value={value.mode} onChange={(e) => update('mode', e.target.value)}>
          <option value="area">مساحت چاپ × نرخ هر سانتی‌متر مربع</option>
          <option value="fixed">هزینهٔ ثابت برای هر محل و نرخ مساحت برای طرح‌های بزرگ‌تر</option>
        </select>
      </label>
      <div className="delivery-grid">
        {rateKeys
          .filter((key) => key === 'ratePerCm2' || value.mode === 'fixed')
          .map((key) => (
            <label key={key}>
              {labels[key]} (تومان)
              <input
                type="number"
                name={key}
                min="0"
                max="100000000"
                step="1"
                value={value[key] ?? ''}
                onChange={(e) => update(key, e.target.value === '' ? null : Number(e.target.value))}
                required
              />
            </label>
          ))}
      </div>
      {value.mode === 'area' && value.ratePerCm2 != null && (
        <p className="notice">
          چاپ اصلی در کادر {fa(frame.maxWidthCm)} × {fa(frame.maxHeightCm)} سانتی‌متری،{' '}
          {money(frame.maxWidthCm * frame.maxHeightCm * value.ratePerCm2)} تومان می‌شود.
        </p>
      )}
      <PlacementOffsets offsets={value.offsets || {}} change={(data) => update('offsets', data)} />
      <p className="muted">
        قیمت پایه را در صفحهٔ محصول خام تنظیم کن. تغییر تعرفه فقط روی سبد و سفارش‌های جدید اثر دارد. قیمت محصول
        آماده شامل چاپ است.
      </p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button className="button" disabled={busy}>
        {busy ? <SkeletonMark /> : <Save size={17} />}
        {busy ? 'در حال ذخیرهٔ تعرفه…' : 'ذخیرهٔ تعرفهٔ چاپ'}
      </button>
    </form>
  );
}
