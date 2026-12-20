'use client';
import React, { useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowUpLeft,
  BookOpen,
  Check,
  Eye,
  EyeOff,
  House,
  ImagePlus,
  Layers,
  Pencil,
  Plus,
  Save,
  ShoppingBag,
  Trash2,
} from 'lucide-react';
import { assetUrl, useCatalog } from './commerce-context';
import { trpc } from './trpc';
import { fa } from './data';
import { readImageFile } from './print-api';
import {SkeletonMark} from './loading-state';
import { searchCopy } from './search-copy';

export function SearchFields({ kind, value, change, products }) {
  const empty =
    kind === 'category' &&
    !products.some((p) => p.type === 'ready' && p.status === 'active' && p.category === value.id);
  const preview = searchCopy(kind, value, { empty });
  return (
    <details className="search-fields">
      <summary>
        <span>تنظیمات سئو</span> <small>عنوان و توضیح صفحه در جست‌وجو</small>
      </summary>
      <div className="search-field-grid">
        <div>
          <label>
            عنوان سئو
            <input
              name="seoTitle"
              maxLength={100}
              value={value.seoTitle || ''}
              placeholder="عنوان خودکار"
              onChange={(e) => change('seoTitle', e.target.value)}
            />
          </label>
          <label>
            توضیحات متا
            <textarea
              name="seoDescription"
              rows={3}
              maxLength={200}
              value={value.seoDescription || ''}
              placeholder="توضیح خودکار"
              onChange={(e) => change('seoDescription', e.target.value)}
            />
          </label>
          <small>اگر این دو فیلد را خالی بگذاری، عنوان و توضیح از محتوای صفحه ساخته می‌شوند.</small>
        </div>
        <div className="search-preview">
          <small>پیش‌نمایش تقریبی نتیجهٔ جست‌وجو</small>
          <strong>{preview.title || 'عنوان صفحه'} | لیشا</strong>
          <p>{preview.description || 'خلاصهٔ نوشته اینجا نمایش داده می‌شود.'}</p>
        </div>
      </div>
    </details>
  );
}

const colors = { lilac: 'یاسی', peach: 'هلویی', sage: 'سبز', rose: 'صورتی' };
const blank = { image: '', position: 0, featured: true, published: true };
const emptyCategory = { ...blank, name: '', cardTitle: '', subtitle: '', tone: 'lilac', guide: '', articleId: '' };
const emptyArticle = { ...blank, title: '', text: '', tag: '' };
const pageUrl = (kind, id) => '/' + (kind === 'category' ? 'product-category' : 'journal') + '/' + id + '/';

export function HomeFields({ value, change, product = false }) {
  const field = product ? 'homePosition' : 'position';
  return (
    <div className="placement-fields">
      <label className="content-check">
        <input
          type="checkbox"
          checked={!!value.featured}
          onChange={(e) => change('featured', e.target.checked)}
        />
        <House size={17} />
        نمایش در صفحهٔ اصلی
      </label>
      <label>
        ترتیب نمایش
        <input
          type="number"
          min="0"
          max="9999"
          step="1"
          required
          value={value[field] ?? 0}
          onChange={(e) => change(field, e.target.value === '' ? '' : Number(e.target.value))}
        />
        <small>عدد کوچک‌تر زودتر نمایش داده می‌شود.</small>
      </label>
    </div>
  );
}

function Photo({ row }) {
  if (row.image) return <img src={assetUrl(row.image)} alt="" />;
  return 'title' in row ? <BookOpen /> : <ShoppingBag />;
}

function Editor({ panel, kind, initial, products, articles, save, back, busy, error }) {
  const category = kind === 'category';
  const [form, setForm] = useState(initial);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const change = (name, value) => setForm((current) => ({ ...current, [name]: value }));
  const control = (name) => ({
    name,
    value: form[name] ?? '',
    onChange: (e) => change(name, e.target.value),
  });
  const imageOptions = [
    ...new Set(products.filter((p) => p.status === 'active' && p.image).map((p) => assetUrl(p.image))),
  ];
  const published = articles.filter((a) => a.published !== false);
  async function upload(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(true);
    setUploadError('');
    try {
      if (file.size > 5 * 1024 * 1024) throw Error('حداکثر حجم عکس ۵ مگابایت است.');
      const result = await trpc.admin.media.mutate({ image: await readImageFile(file) });
      change('image', result.url);
    } catch (err) {
      setUploadError(err.message);
    } finally {
      setUploading(false);
    }
  }
  return (
    <form
      ref={panel}
      className="commerce-card content-editor"
      onSubmit={(e) => {
        e.preventDefault();
        if (!uploading && !busy && !uploadError) save(form);
      }}
    >
      <div className="section-top">
        <h2>
          {initial.id ? 'ویرایش' : 'افزودن'} {category ? 'دسته‌بندی' : 'نوشته'}
        </h2>
        <button className="text-link" type="button" disabled={busy} onClick={back}>
          بازگشت به فهرست <ArrowLeft size={16} />
        </button>
      </div>
      <fieldset disabled={busy} className="content-edit-grid">
        <div className="content-fields">
          {category ? (
            <>
              <label>
                نام دسته‌بندی
                <input {...control('name')} required maxLength={60} placeholder="مثلاً تیشرت‌ها" />
              </label>
              <label>
                عنوان کارت صفحهٔ اصلی
                <input
                  {...control('cardTitle')}
                  maxLength={80}
                  placeholder={form.name || 'در صورت خالی بودن، نام دسته نمایش داده می‌شود'}
                />
              </label>
              <label>
                توضیح کوتاه
                <input {...control('subtitle')} maxLength={120} />
              </label>
              <label>
                راهنمای دسته‌بندی
                <textarea {...control('guide')} maxLength={6000} rows={5} />
                <small>این متن پایین فهرست محصولات نمایش داده می‌شود. برای جدا کردن بندها یک سطر خالی بگذار.</small>
              </label>
              <label>
                نوشتهٔ مرتبط
                <select {...control('articleId')}>
                  <option value="">بدون نوشتهٔ مرتبط</option>
                  {form.articleId && !published.some((a) => a.id === form.articleId) && (
                    <option value={form.articleId} disabled>نوشتهٔ انتخاب‌شده منتشر نشده است</option>
                  )}
                  {published.map((a) => <option key={a.id} value={a.id}>{a.title}</option>)}
                </select>
                <small>فقط پیوند نوشته‌های منتشرشده در صفحهٔ دسته نمایش داده می‌شود.</small>
              </label>
              <label>
                رنگ کارت
                <select {...control('tone')}>
                  {Object.entries(colors).map(([v, label]) => (
                    <option key={v} value={v}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
            </>
          ) : (
            <>
              <label>
                عنوان نوشته
                <input
                  {...control('title')}
                  maxLength={150}
                  required
                  placeholder="عنوانی که روی کارت نمایش داده می‌شود"
                />
              </label>
              <label>
                برچسب
                <input {...control('tag')} maxLength={80} placeholder="مثلاً راهنمای خرید" />
              </label>
              <label>
                متن نوشته
                <textarea
                  {...control('text')}
                  required
                  maxLength={50000}
                  rows={10}
                  placeholder="متن کامل مقاله را اینجا بنویس…"
                />
                <small>
                  با یک خط خالی پاراگراف تازه بساز. ابتدای سطر برای تیتر <bdi dir="ltr">## </bdi> و برای فهرست{' '}
                  <bdi dir="ltr">- </bdi> بگذار و بعد فاصله بزن. برای لینک داخلی از الگوی{' '}
                  <bdi dir="ltr">[فروشگاه](/shop/)</bdi> استفاده کن.
                </small>
              </label>
            </>
          )}
          {initial.id ? (
            <div className="content-url">
              <span>نشانی ثابت</span>
              <bdi dir="ltr">{pageUrl(kind, form.id)}</bdi>
            </div>
          ) : (
            <label>
              نشانی صفحه (اختیاری)
              <input
                dir="ltr"
                name="id"
                value={form.id || ''}
                onChange={(e) => change('id', e.target.value.trim().toLowerCase() || undefined)}
                maxLength={80}
                pattern="[a-z0-9]+(\x2D[a-z0-9]+)*"
                placeholder={category ? 't-shirts' : 'my-first-post'}
              />
              <small>حروف کوچک انگلیسی، عدد و خط تیره. اگر خالی بماند، نشانی خودکار ساخته می‌شود.</small>
            </label>
          )}
        </div>
        <div className="content-visual">
          <strong>پیش‌نمایش کارت</strong>
          <div
            className={
              category ? 'content-preview category-card ' + form.tone : 'content-preview article-card'
            }
          >
            {category ? (
              <>
                <span className="category-art">
                  <Photo row={form} />
                </span>
                <div>
                  <h3>{form.cardTitle || form.name || 'نام دسته‌بندی'}</h3>
                  <p>{form.subtitle}</p>
                </div>
                <i className="circle-arrow">
                  <ArrowUpLeft />
                </i>
              </>
            ) : (
              <>
                <div>
                  <Photo row={form} />
                </div>
                <span>{form.tag}</span>
                <h3>{form.title || 'عنوان نوشته'}</h3>
              </>
            )}
          </div>
          <label className="button light upload-cover">
            <ImagePlus size={18} />
            {uploading ? 'در حال بارگذاری…' : 'بارگذاری تصویر'}
            <input
              type="file"
              aria-label="بارگذاری تصویر"
              accept="image/png,image/jpeg,image/webp"
              disabled={uploading}
              onChange={upload}
            />
          </label>
          <small>JPG، PNG یا WebP تا ۵ مگابایت</small>
          {!category && !form.image && <small>برای نوشته یک تصویر بارگذاری یا انتخاب کن.</small>}
          {category && form.image && (
            <button type="button" className="text-link" disabled={uploading}
              onClick={() => {change('image', '');setUploadError('');}}>
              برداشتن تصویر
            </button>
          )}
          {uploadError && (
            <p role="alert" className="error">
              {uploadError}
            </p>
          )}
          {!!imageOptions.length && <div className="cover-options" aria-label="انتخاب از تصاویر فروشگاه">
            {imageOptions.map((url, i) => (
              <button
                type="button"
                key={url}
                aria-label={'انتخاب تصویر ' + fa(i + 1)}
                disabled={uploading}
                aria-pressed={form.image === url}
                onClick={() => {
                  change('image', url);
                  setUploadError('');
                }}
              >
                <img src={url} loading="lazy" alt="" />
                {form.image === url && <Check size={14} />}
              </button>
            ))}
          </div>}
        </div>
        <SearchFields kind={kind} value={form} change={change} products={products} />
        <div className="content-publishing">
          <label className="content-check">
            <input
              type="checkbox"
              checked={form.published}
              onChange={(e) => change('published', e.target.checked)}
            />
            <Eye size={17} />
            انتشار در سایت
          </label>
          <HomeFields value={form} change={change} />
          {!form.published && (
            <p className="muted">
              {category
                ? 'با پنهان کردن این دسته، محصولات آمادهٔ آن هم تا انتشار دوباره از فروشگاه پنهان می‌شوند.'
                : 'پیش‌نویس فقط در پنل مدیریت دیده می‌شود.'}
            </p>
          )}
        </div>
      </fieldset>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="editor-save">
        <button className="button" disabled={busy || uploading || !!uploadError || (!category && !form.image)}>
          {busy ? <SkeletonMark /> : <Save size={17} />}
          {busy
            ? 'در حال ذخیره…'
            : category
              ? 'ذخیرهٔ دسته‌بندی'
              : form.published
                ? 'ذخیره و انتشار نوشته'
                : 'ذخیرهٔ پیش‌نویس'}
        </button>
        <button type="button" className="text-link" disabled={busy} onClick={back}>
          انصراف
        </button>
      </div>
    </form>
  );
}

function Tool({ label, icon: Icon, active, disabled, onClick, danger }) {
  return (
    <button
      type="button"
      className={'admin-icon-button' + (danger ? ' danger' : '')}
      title={label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
    >
      <Icon size={17} />
    </button>
  );
}

export function ContentManager({ kind, rows, products, articles, refresh, viewProducts }) {
  const catalog = useCatalog();
  const category = kind === 'category';
  const [editing, setEditing] = useState(null);
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState('');
  const [query, setQuery] = useState('');
  const noun = category ? 'دسته‌بندی' : 'نوشته';
  const Icon = category ? Layers : BookOpen;
  const panel = React.useRef(null);
  const changing = React.useRef(false);
  React.useEffect(() => {
    if (changing.current) panel.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
    changing.current = false;
  }, [editing]);
  function edit(row) {
    changing.current = true;
    setEditing(row);
    setError('');
    setMessage('');
  }
  async function submit(row, remove = false) {
    if (busy) return;
    const { id, version } = row;
    const name = row.name || row.title;
    if (remove && !window.confirm('«' + name + '» حذف شود؟')) return;
    if (
      category &&
      row.id &&
      !row.published &&
      rows.find((c) => c.id === id)?.published &&
      products.some((p) => p.category === id && p.type === 'ready' && p.status === 'active') &&
      !remove &&
      !window.confirm('محصولات آمادهٔ این دسته هم از فروشگاه پنهان می‌شوند. ادامه می‌دهی؟')
    )
      return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      if (remove) await trpc.admin.deleteContent.mutate({ kind, id, version });
      else if (category) await trpc.admin.saveCategory.mutate(row);
      else await trpc.admin.saveArticle.mutate(row);
      changing.current = !!editing;
      setEditing(null);
      setQuery('');
      await refresh();
      setMessage(remove ? '«' + name + '» حذف شد.' : '«' + name + '» ذخیره شد.');
    } catch (e) {
      setError(e.message);
      if (!editing) panel.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
    } finally {
      setBusy(false);
    }
  }
  if (editing)
    return (
      <Editor
        panel={panel}
        kind={kind}
        initial={editing}
        products={products}
        articles={articles ?? catalog.articles}
        busy={busy}
        error={error}
        save={submit}
        back={() => edit(null)}
      />
    );
  const list = rows.filter((row) =>
    [row.name, row.title, row.tag, row.id].some((t) => t?.includes(query.trim())),
  );
  return (
    <div ref={panel} className="commerce-card content-manager">
      <div className="section-top">
        <h2>
          <Icon size={22} />
          {category ? 'دسته‌بندی محصولات' : 'نوشته‌های دفترچه'} <small>{fa(rows.length)}</small>
        </h2>
        <button
          className="button"
          disabled={busy}
          onClick={() => edit(category ? emptyCategory : emptyArticle)}
        >
          <Plus size={17} />
          {noun} جدید
        </button>
      </div>
      <div className="content-tools">
        <label className="admin-search">
          <input
            type="search"
            aria-label={'جستجوی ' + noun}
            placeholder={'جستجوی ' + noun + '…'}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <span>
          <House size={16} /> نمایش در خانه
        </span>
        <span>
          <Eye size={16} /> انتشار در سایت
        </span>
      </div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {message && (
        <p className="notice" role="status">
          {message}
        </p>
      )}
      <div className="content-rows">
        {list.map((row) => {
          const name = row.name || row.title;
          const count = category
            ? products.filter((p) => p.category === row.id && p.type === 'ready' && p.status !== 'archived')
                .length
            : 0;
          return (
            <article className="content-row" key={row.id}>
              <div className={'content-thumb ' + (row.tone || 'lilac')}>
                <Photo row={row} />
              </div>
              <div className="content-row-info">
                <h3>
                  {row.published ? (
                    <Link href={pageUrl(kind, row.id)}>
                      {name} <ArrowUpLeft size={15} />
                    </Link>
                  ) : (
                    name
                  )}
                </h3>
                <div>
                  {category ? (
                    <button className="text-link" onClick={() => viewProducts(row.id)}>
                      {fa(count)} محصول <ArrowLeft size={14} />
                    </button>
                  ) : (
                    row.tag && <span>{row.tag}</span>
                  )}
                  <span>ترتیب {fa(row.position)}</span>
                  <span className={'content-state ' + (row.published ? 'public' : '')}>
                    {row.published
                      ? row.featured
                        ? 'سایت و خانه'
                        : 'فقط سایت'
                      : category
                        ? 'پنهان'
                        : 'پیش‌نویس'}
                  </span>
                </div>
              </div>
              <div className="admin-icon-actions">
                <Tool label={'ویرایش ' + name} icon={Pencil} disabled={busy} onClick={() => edit(row)} />
                <Tool
                  label={(row.featured ? 'برداشتن از خانه ' : 'نمایش در خانه ') + name}
                  icon={House}
                  active={row.featured}
                  disabled={busy}
                  onClick={() => submit({ ...row, featured: !row.featured })}
                />
                <Tool
                  label={(row.published ? 'پنهان کردن ' : 'انتشار ') + name}
                  icon={row.published ? Eye : EyeOff}
                  active={row.published}
                  disabled={busy}
                  onClick={() => submit({ ...row, published: !row.published })}
                />
                <Tool
                  label={'حذف ' + name}
                  icon={Trash2}
                  danger
                  disabled={busy}
                  onClick={() => submit(row, true)}
                />
              </div>
            </article>
          );
        })}
        {!list.length && (
          <p className="notice">
            {query ? 'چیزی با این نام پیدا نشد.' : 'اولین ' + noun + ' را از همین‌جا اضافه کن.'}
          </p>
        )}
      </div>
    </div>
  );
}
