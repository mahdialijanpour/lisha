'use client';
import React, { useEffect, useState } from 'react';
import { ArrowLeft, Save, Upload, Plus, Trash2, ImagePlus, Palette } from 'lucide-react';
import { assetUrl } from './commerce-context';
import { trpc } from './trpc';
import { readImageFile } from './print-api';
import { fa } from './data';
import { HomeFields, SearchFields } from './admin-content';
import {SkeletonMark} from './loading-state';
import { models } from '../shared/print-spec';
import { showToast } from './toast-events';

const newVariant = () => ({
  sku: '',
  size: '',
  colorId: '',
  colorName: '',
  colorHex: '',
  stock: 0,
  price: null,
  active: true,
});

export const newProduct = (category, published = true) => ({
  name: '',
  subtitle: '',
  description: '',
  category,
  featured: true,
  homePosition: 0,
  type: 'ready',
  price: '',
  image: '',
  status: published ? 'active' : 'draft',
  badge: '',
  variants: [newVariant()],
});

function ProductType({ product, products, change }) {
  const existing = Object.entries(models).map(([kind, { name }]) => ({
    kind,
    name,
    item: products.find((p) => p.id === 'blank-' + kind),
  }));
  return (
    <>
      <label className="full-field">
        نوع محصول
        <select
          value={product.type === 'custom' ? product.kind : 'ready'}
          disabled={!!product.id}
          onChange={(e) => change(e.target.value)}
        >
          <option value="ready">محصول آماده</option>
          {existing.map(({ kind, name, item }) => (
            <option key={kind} value={kind} disabled={!!item && item.id !== product.id}>
              {name} خام برای چاپ دلخواه
              {item && item.id !== product.id && (item.status === 'archived' ? ' (حذف‌شده)' : ' (ثبت‌شده)')}
            </option>
          ))}
        </select>
        {!product.id &&
          existing
            .filter((row) => row.item)
            .map(({ kind, name, item }) => (
              <small key={kind}>
                {name} خام با نام «{item.name}» ثبت شده است.{' '}
                {item.status === 'archived'
                  ? 'برای بازیابی، در فهرست محصولات گزینهٔ «حذف‌شده‌ها» را انتخاب کن.'
                  : 'از فهرست محصولات ویرایشش کن.'}
              </small>
            ))}
      </label>
    </>
  );
}

function ReadyPrint({ value, change }) {
  return (
    <>
      <label className="content-check">
        <input
          type="checkbox"
          checked={!!value}
          onChange={(e) => change(e.target.checked ? { widthCm: '', heightCm: '' } : null)}
        />
        این محصول چاپ آماده دارد و هزینهٔ آن در قیمت نهایی لحاظ شده است
      </label>
      {value && (
        <div className="delivery-grid">
          {['widthCm', 'heightCm'].map((key) => (
            <label key={key}>
              {key === 'widthCm' ? 'عرض' : 'ارتفاع'} چاپ (سانتی‌متر)
              <input
                type="number"
                dir="ltr"
                min="0.01"
                max="500"
                step="0.01"
                required
                value={value[key]}
                onChange={(e) => change({ ...value, [key]: e.target.value })}
              />
            </label>
          ))}
        </div>
      )}
    </>
  );
}

export function ProductEditor({ initial, onSave, onCancel, categories, products }) {
  const formRef = React.useRef(null);
  useEffect(() => {
    formRef.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
  }, []);
  const [p, setP] = useState(() => structuredClone(initial)),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [uploading, setUploading] = useState(false);
  const field = (key, value) => setP((prev) => ({ ...prev, [key]: value }));
  const variant = (index, key, value) =>
    setP((prev) => ({
      ...prev,
      variants: prev.variants.map((v, i) => (i === index ? { ...v, [key]: value } : v)),
    }));
  async function submit(e) {
    e.preventDefault();
    if (busy || uploading) return;
    if (!p.image) {
      const message = 'برای محصول تصویر بارگذاری کن.';
      showToast(message, 'warning');
      return setError(message);
    }
    setBusy(true);
    setError('');
    try {
      const saved = await trpc.admin.saveProduct.mutate({
        id: p.id,
        data: {
          ...p,
          price: Number(p.price),
          includedPrint:
            p.type === 'ready' && p.includedPrint
              ? {
                  widthCm: Number(p.includedPrint.widthCm),
                  heightCm: Number(p.includedPrint.heightCm),
                }
              : null,
          variants: p.variants.map((v) => ({
            ...v,
            size: v.size.trim(),
            stock: Number(v.stock),
            price: v.price === '' || v.price === null ? null : Number(v.price),
          })),
        },
      });
      await onSave(saved);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function upload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setUploading(true);
    setError('');
    try {
      if (file.size > 5 * 1024 * 1024) throw Error('تصویر باید کمتر از ۵ مگابایت باشد.');
      const result = await trpc.admin.media.mutate({ image: await readImageFile(file) });
      field('image', result.url);
    } catch (e) {
      setError(e.message);
    } finally {
      setUploading(false);
    }
  }
  return (
    <form ref={formRef} className="commerce-card product-editor" onSubmit={submit}>
      <div className="section-top">
        <h2>{p.id ? 'ویرایش دلخوشی' : 'یه دلخوشی تازه'}</h2>
        <button type="button" className="text-link" onClick={onCancel}>
          برگشت به محصولات <ArrowLeft size={16} />
        </button>
      </div>
      <div className="product-editor-top">
        <div className="admin-photo">
          {p.image ? (
            <img src={assetUrl(p.image)} alt="تصویر محصول" />
          ) : (
            <div className="admin-photo-placeholder">
              <ImagePlus size={32} />
              <span>تصویر محصول الزامی است</span>
              <small>PNG، JPG یا WebP تا ۵ مگابایت</small>
            </div>
          )}
          <label className="button light">
            <Upload size={16} />
            {uploading ? 'در حال بارگذاری…' : 'انتخاب تصویر'}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={upload}
              disabled={uploading || busy}
            />
          </label>
        </div>
        <div className="delivery-grid">
          <ProductType
            product={p}
            products={products}
            change={(kind) =>
              setP((prev) => ({
                ...prev,
                type: kind === 'ready' ? 'ready' : 'custom',
                kind: kind === 'ready' ? undefined : kind,
              }))
            }
          />
          <label className="full-field">
            نام محصول
            <input value={p.name} onChange={(e) => field('name', e.target.value)} required maxLength="120" />
          </label>
          <label>
            دسته‌بندی
            <select required value={p.category} onChange={(e) => field('category', e.target.value)}>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {!c.published ? ' (پنهان)' : ''}
                </option>
              ))}
            </select>
          </label>
          <label>
            وضعیت انتشار
            <select value={p.status} onChange={(e) => field('status', e.target.value)}>
              <option value="draft">پیش‌نویس</option>
              <option value="active">منتشرشده</option>
              <option value="archived">آرشیو</option>
            </select>
          </label>
          <label>
            {p.type === 'custom' ? 'قیمت لباس خام بدون چاپ (تومان)' : 'قیمت نهایی محصول (تومان)'}
            <input
              type="number"
              min="1000"
              max="100000000"
              step="1"
              required
              value={p.price}
              onChange={(e) => field('price', e.target.value)}
            />
          </label>
          <label>
            برچسب محصول
            <input
              maxLength="50"
              value={p.badge || ''}
              onChange={(e) => field('badge', e.target.value)}
              placeholder="مثلاً تازه رسیده"
            />
          </label>
          <label className="full-field">
            زیرعنوان
            <input
              maxLength="180"
              value={p.subtitle || ''}
              onChange={(e) => field('subtitle', e.target.value)}
            />
          </label>
        </div>
      </div>
      {p.type === 'ready' && (
        <>
          <HomeFields value={p} change={field} product />
          <ReadyPrint value={p.includedPrint} change={(value) => field('includedPrint', value)} />
          {categories.some((c) => c.id === p.category && !c.published) && (
            <p className="notice">این دسته پنهان است. برای نمایش محصول، دسته را هم منتشر کن.</p>
          )}
        </>
      )}
      <label>
        توضیحات محصول
        <textarea
          rows="5"
          maxLength="6000"
          value={p.description || ''}
          onChange={(e) => field('description', e.target.value)}
        />
      </label>
      <div className="delivery-grid">
        <label className="full-field">
          راهنمای سایز و ابعاد
          <textarea
            rows="4"
            maxLength="3000"
            value={p.sizeGuide || ''}
            onChange={(e) => field('sizeGuide', e.target.value)}
          />
        </label>
        <label>
          راهنمای نگهداری
          <textarea
            rows="3"
            maxLength="2000"
            value={p.care || ''}
            onChange={(e) => field('care', e.target.value)}
          />
        </label>
        <label>
          توضیحات ارسال
          <textarea
            rows="3"
            maxLength="2000"
            value={p.shippingNote || ''}
            onChange={(e) => field('shippingNote', e.target.value)}
          />
        </label>
      </div>
      {p.type === 'ready' && <SearchFields kind="product" value={p} change={field} />}
      <div className="section-top">
        <div>
          <h3>رنگ‌ها، سایزها و موجودی</h3>
          <p className="muted">موجودی کل شامل رزروشده‌هاست. قیمت خالی هر تنوع، همان قیمت پایه است.</p>
          <p className="muted">
            سایز را به دلخواه بنویس. برای هر رنگ در سایزهای مختلف از یک شناسهٔ رنگ یکسان استفاده کن.
          </p>
        </div>
        <button
          className="button light"
          type="button"
          onClick={() => field('variants', [...p.variants, newVariant()])}
          disabled={p.variants.length >= 100}
        >
          <Plus size={16} />
          تنوع جدید
        </button>
      </div>
      <div className="admin-table-scroll">
        <table className="variant-table">
          <thead>
            <tr>
              <th>کد کالا (SKU)</th>
              <th>سایز</th>
              <th>شناسه رنگ</th>
              <th>نام رنگ</th>
              <th>رنگ</th>
              <th>موجودی کل</th>
              <th>رزرو</th>
              <th>قیمت ویژه (تومان)</th>
              <th>فعال</th>
              <th>حذف ردیف جدید</th>
            </tr>
          </thead>
          <tbody>
            {p.variants.map((v, i) => (
              <tr key={v.id || `new-${i}`}>
                <td>
                  <input
                    aria-label={`کد کالا ${i + 1}`}
                    value={v.sku}
                    dir="ltr"
                    onChange={(e) => variant(i, 'sku', e.target.value)}
                    required
                    maxLength="100"
                  />
                </td>
                <td>
                  <input
                    aria-label={`سایز ${i + 1}`}
                    value={v.size}
                    onChange={(e) => variant(i, 'size', e.target.value)}
                    required
                    maxLength="30"
                    dir="auto"
                  />
                </td>
                <td>
                  <input
                    aria-label={`شناسه رنگ ${i + 1}`}
                    value={v.colorId}
                    onChange={(e) => variant(i, 'colorId', e.target.value)}
                    dir="ltr"
                    maxLength="40"
                    title="حروف کوچک انگلیسی، عدد یا خط تیره"
                    pattern="[a-z0-9\-]+"
                    required
                  />
                </td>
                <td>
                  <input
                    aria-label={`نام رنگ ${i + 1}`}
                    value={v.colorName}
                    onChange={(e) => variant(i, 'colorName', e.target.value)}
                    maxLength="60"
                    required
                  />
                </td>
                <td>
                  <div className="variant-color">
                    <label className={/^#[0-9a-f]{6}$/i.test(v.colorHex) ? 'selected-color' : ''}>
                      <Palette size={18} />
                      <input
                        aria-label={`رنگ ${i + 1}`}
                        type="color"
                        ref={(node) => {
                          if (node && /^#[0-9a-f]{6}$/i.test(v.colorHex)) node.value = v.colorHex;
                        }}
                        onChange={(e) => variant(i, 'colorHex', e.target.value)}
                      />
                    </label>
                    <input
                      aria-label={`کد رنگ ${i + 1}`}
                      dir="ltr"
                      required
                      placeholder="#RRGGBB"
                      pattern="#[a-fA-F0-9]{6}"
                      maxLength="7"
                      value={v.colorHex}
                      onChange={(e) => variant(i, 'colorHex', e.target.value)}
                    />
                  </div>
                </td>
                <td>
                  <input
                    aria-label={`موجودی ${i + 1}`}
                    type="number"
                    min={v.reserved || 0}
                    max="1000000"
                    step="1"
                    required
                    value={v.stock}
                    onChange={(e) => variant(i, 'stock', e.target.value)}
                  />
                </td>
                <td>{fa(v.reserved || 0)}</td>
                <td>
                  <input
                    aria-label={`قیمت ویژه ${i + 1}`}
                    type="number"
                    min="1000"
                    max="100000000"
                    step="1"
                    placeholder="قیمت پایه"
                    value={v.price ?? ''}
                    onChange={(e) => variant(i, 'price', e.target.value)}
                  />
                </td>
                <td>
                  <input
                    aria-label={`فعال بودن تنوع ${i + 1}`}
                    type="checkbox"
                    checked={v.active !== false}
                    onChange={(e) => variant(i, 'active', e.target.checked)}
                  />
                </td>
                <td>
                  {!v.id && p.variants.length > 1 && (
                    <button
                      type="button"
                      className="admin-icon-button danger"
                      aria-label={`حذف ردیف ${i + 1}`}
                      onClick={() =>
                        field(
                          'variants',
                          p.variants.filter((_, index) => index !== i),
                        )
                      }
                    >
                      <Trash2 size={16} />
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {p.type === 'custom' && (
        <p className="notice">
          با انتشار این لباس، تنوع‌های فعالش در بخش چاپ دلخواه نمایش داده می‌شوند. تعرفهٔ چاپ را هم در تنظیمات
          فروشگاه ثبت کن.
        </p>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="editor-save">
        <button className="button" disabled={busy || uploading}>
          {busy ? <SkeletonMark /> : <Save size={17} />}
          {busy ? 'در حال ذخیره…' : 'ذخیرهٔ محصول و موجودی'}
        </button>
        <small>تغییرات هم‌زمان موجودی بررسی می‌شوند؛ در صورت اختلاف، محصول را دوباره باز کن.</small>
      </div>
    </form>
  );
}
