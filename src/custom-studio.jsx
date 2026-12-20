import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Upload, Check, Trash2, ArrowLeft, Image, Ruler, Heart, Plus, Files } from 'lucide-react';
import { cartDesignPrice, printCharge } from '../shared/pricing';
import { PriceBreakdown } from './pricing-ui';
import { useCatalog, assetUrl } from './commerce-context';
import { preferredVariant } from './store';
import { money, fa } from './data';
import {
  productionPlacement,
  printableGarments,
  parts,
  slots,
  slotIds,
  fitDimensions,
  calibration,
} from '../shared/print-spec';
import { trpc } from './trpc';
import { readImageFile, imagePreview } from './print-api';
import { PhotoPrintViewer } from './photo-print-viewer';
import {PageSkeleton} from './loading-state';

const frameLabel = (slot = slots['front.center']) => fa(slot.maxWidthCm) + ' × ' + fa(slot.maxHeightCm);
export function CustomStudio({ add, initialDesign }) {
  const { allProducts, pricing, loading, error } = useCatalog();
  const garments = printableGarments(allProducts);
  if (loading) return <section className="wrap skeleton-page"><PageSkeleton variant="studio" label="در حال آماده‌سازی کارگاه چاپ"/></section>;
  if (!garments.length || !pricing)
    return (
      <section className="wrap empty">
        <Image />
        <h2>چاپ دلخواه فعلاً در دسترس نیست</h2>
        {error && <p role="alert">{error}</p>}
        <Link className="button" href="/shop/">
          دیدن محصولات فروشگاه <ArrowLeft size={16} />
        </Link>
      </section>
    );
  return <StudioEditor add={add} initialDesign={initialDesign} garments={garments} pricing={pricing} />;
}
function StudioEditor({ add, initialDesign, garments, pricing }) {
  const saved = initialDesign?.custom || {},
    legacy = initialDesign && saved.schemaVersion !== 3;
  const [selection, setSelection] = useState({
    kind: saved.kind,
    colorId: saved.colorId,
    size: initialDesign?.size,
  });
  const catalogProduct =
    garments.find((p) => p.kind === selection.kind) || garments.find((p) => p.available > 0) || garments[0];
  const { kind, variants } = catalogProduct;
  const variant =
    preferredVariant(variants, selection.colorId, selection.size) ||
    variants.find((v) => v.available > 0) ||
    variants[0];
  const { colorId, size, available } = variant;
  const color = { name: variant.colorName, hex: variant.colorHex };
  const colors = [...new Map(variants.map((v) => [v.colorId, v])).values()];
  const sizes = variants.filter((v) => v.colorId === colorId);
  const model = { ...catalogProduct, price: variant.price ?? catalogProduct.price };
  const [prints, setPrints] = useState(saved.schemaVersion === 3 ? saved.prints || {} : {});
  const [selectedSlot, setActiveSlot] = useState('front.center'),
    [view, setView] = useState('front');
  const activeSlot =
    slotIds(kind).includes(selectedSlot) || (selectedSlot === 'hood.both' && kind === 'hoodies')
      ? selectedSlot
      : 'front.center';
  const part = activeSlot === 'hood.both' ? 'hood' : slots[activeSlot].part;
  const [pending, setPending] = useState(false),
    [error, setError] = useState(''),
    [note, setNote] = useState(saved.note || '');
  const inputRef = useRef(),
    settingsRef = useRef(),
    live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  const allowed = slotIds(kind),
    activePrints = Object.fromEntries(
      Object.entries(prints)
        .filter(([id, p]) => allowed.includes(id) && p.assetId)
        .map(([id, p]) => [id, { ...p, ...fitDimensions(id, p.widthCm, p.width, p.height) }]),
    );
  const entries = Object.entries(activePrints),
    count = entries.length,
    targets = activeSlot === 'hood.both' ? ['hood.right', 'hood.left'] : [activeSlot];
  const price = cartDesignPrice(model.price, { kind, prints: activePrints }, pricing);
  const primary = targets[0],
    current = prints[primary],
    s = slots[primary],
    dimensions = current ? fitDimensions(primary, current.widthCm, current.width, current.height) : null;
  function jump(ref) {
    ref.current?.scrollIntoView({
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      block: 'start',
    });
  }
  function chooseSlot(id) {
    setActiveSlot(id);
    setView(slots[id === 'hood.both' ? 'hood.right' : id].view);
    setError('');
    if (inputRef.current) inputRef.current.value = '';
  }
  function choosePart(id) {
    chooseSlot(slotIds(kind, id)[0]);
  }
  function chooseKind(id) {
    setSelection({ kind: id, colorId, size });
    if ((part === 'hood' && id !== 'hoodies') || !slotIds(id).includes(primary)) {
      chooseSlot('front.center');
    }
  }
  function placeAsset(asset) {
    if (
      targets.some(
        (id) => fitDimensions(id, slots[id].maxWidthCm, asset.width, asset.height).maxWidthCm < 0.5,
      )
    ) {
      setError('نسبت طول و عرض این تصویر برای این محل مناسب نیست.');
      return;
    }
    setPrints((previous) => {
      const next = { ...previous };
      for (const id of targets) {
        const d = fitDimensions(id, slots[id].maxWidthCm, asset.width, asset.height);
        next[id] = { ...asset, assetId: asset.assetId || asset.id, widthCm: d.widthCm, heightCm: d.heightCm };
      }
      return next;
    });
  }
  async function upload(event) {
    const file = event.target.files?.[0];
    if (!file || pending) return;
    setError('');
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setError('یک تصویر PNG، JPG یا WebP انتخاب کن.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError('حجم فایل اصلی باید حداکثر ۱۰ مگابایت باشه.');
      return;
    }
    setPending(true);
    try {
      const original = await readImageFile(file),
        preview = await imagePreview(original);
      const asset = await trpc.upload.mutate({ original, preview, fileName: file.name });
      if (live.current) placeAsset(asset);
    } catch (e) {
      if (live.current) setError(e.message);
    } finally {
      if (live.current) setPending(false);
    }
  }
  function resize(width) {
    setPrints((previous) => {
      const next = { ...previous };
      for (const id of targets)
        if (next[id]) {
          const d = fitDimensions(id, width, next[id].width, next[id].height);
          next[id] = { ...next[id], widthCm: d.widthCm, heightCm: d.heightCm };
        }
      return next;
    });
  }
  function remove() {
    setPrints((previous) => {
      const next = { ...previous };
      targets.forEach((id) => delete next[id]);
      return next;
    });
    if (inputRef.current) inputRef.current.value = '';
  }
  function save() {
    if (!count || pending || !available) return;
    add(
      {
        id: model.id,
        variantId: variant.id,
        name: model.name,
        price: price.unitTotal,
        pricing: price,
        image: model.image,
      },
      size,
      1,
      {
        schemaVersion: 3,
        kind,
        colorId,
        color: color.hex,
        colorName: color.name,
        model: { name: model.name, sku: variant.sku, image: model.image, price: model.price },
        sizeGuide: model.sizeGuide,
        prints: activePrints,
        note,
        calibration,
        offsets: pricing.offsets?.[kind],
      },
    );
  }
  return (
    <>
      <section className="wrap custom-studio print-studio">
        <div className="design-preview photo-design-preview multi-design-preview">
          <div className="preview-topline">
            <span className="eyebrow">پیش‌نمایش روی عکس لباس</span>
            <span className="preview-model">
              {model.name} · {color.name}
            </span>
          </div>
          <PhotoPrintViewer
            modelName={model.name}
            kind={kind}
            color={color.hex}
            size={size}
            prints={activePrints}
            activeSlot={primary}
            view={view}
            setView={setView}
          />
          <div className="preview-caption">
            <span>
              {parts[s.part]} · {s.name}
            </span>
            <span>
              {fa(count)} محل چاپ · سایز <b dir="ltr">{size}</b>
            </span>
          </div>
          <p>
            عکس‌ها بدون پس‌زمینه‌اند. رنگ و چیدمان تقریبی‌اند؛ اندازه‌های سانتی‌متری در خلاصهٔ طرح ثبت می‌شوند.
          </p>
          <button className="viewer-return-settings" onClick={() => jump(settingsRef)}>
            برگشت به تنظیمات چاپ <ArrowLeft size={13} />
          </button>
        </div>
        <div className="studio-controls photo-studio-controls">
          <span className="eyebrow">این یکی، قصه‌ی خودته</span>
          <h2>بیا یه چیز قشنگ بسازیم</h2>
          {legacy && (
            <p className="notice">
              طرح قبلی فقط فایل فشردهٔ مرورگر را دارد. برای ارسال فایل اصلی به چاپ، طرح‌ها را دوباره بارگذاری
              کن.
            </p>
          )}
          <fieldset>
            <legend>
              <span>۰۱</span> مدل لباس رو انتخاب کن
            </legend>
            <div className="garment-model-options">
              {garments.map((m) => (
                <button
                  key={m.id}
                  aria-pressed={kind === m.kind}
                  className={kind === m.kind ? 'selected' : ''}
                  onClick={() => chooseKind(m.kind)}
                >
                  {m.image && <img src={assetUrl(m.image)} alt="" />}
                  <span>
                    <strong>{m.name}</strong>
                    {m.subtitle && <small>{m.subtitle}</small>}
                  </span>
                  <i>{kind === m.kind && <Check size={13} />}</i>
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend>
              <span>۰۲</span> رنگ دلخواهت <small>{color.name}</small>
            </legend>
            <div className="studio-colors">
              {colors.map((c) => (
                <button
                  key={c.colorId}
                  aria-label={c.colorName}
                  aria-pressed={colorId === c.colorId}
                  onClick={() => setSelection({ kind, colorId: c.colorId, size })}
                >
                  <i style={{ background: c.colorHex }} />
                  {c.colorName}
                  {colorId === c.colorId && <Check size={14} />}
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset className="studio-size-field">
            <legend>
              <span>۰۳</span> سایزت رو انتخاب کن
            </legend>
            {model.sizeGuide && (
              <a className="studio-size-guide" href="#print-size-guide">
                راهنمای سایز <Ruler size={14} />
              </a>
            )}
            <div className="studio-size-options">
              {sizes.map((v) => (
                <button
                  key={v.id}
                  className={size === v.size ? 'active' : ''}
                  aria-pressed={size === v.size}
                  disabled={!v.available}
                  title={!v.available ? 'ناموجود' : undefined}
                  onClick={() => setSelection({ kind, colorId, size: v.size })}
                >
                  {v.size}
                  {size === v.size && <Check size={12} />}
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset ref={settingsRef} className="art-upload-field multi-art-field">
            <legend>
              <span>۰۴</span> روی کدوم قسمت چاپ کنیم؟ <small>{fa(count)} محل چاپ</small>
            </legend>
            <div className="print-zone-options">
              {Object.entries(parts)
                .filter(([id]) => kind === 'hoodies' || id !== 'hood')
                .map(([id, name]) => (
                  <button
                    key={id}
                    className={part === id ? 'active' : ''}
                    aria-pressed={part === id}
                    onClick={() => choosePart(id)}
                  >
                    <span>{name}</span>
                    <b>
                      {entries.some(([slot]) => slots[slot].part === id) ? (
                        <Check size={13} />
                      ) : (
                        <Plus size={13} />
                      )}
                    </b>
                  </button>
                ))}
            </div>
            <div className="placement-presets" aria-label="محل قرارگیری طرح">
              {slotIds(kind, part).map((id) => (
                <button
                  key={id}
                  aria-pressed={activeSlot === id}
                  className={activeSlot === id ? 'active' : ''}
                  onClick={() => chooseSlot(id)}
                >
                  {slots[id].name}
                  {activePrints[id] && <Check size={12} />}
                </button>
              ))}
              {part === 'hood' && (
                <button
                  aria-pressed={activeSlot === 'hood.both'}
                  className={activeSlot === 'hood.both' ? 'active' : ''}
                  onClick={() => chooseSlot('hood.both')}
                >
                  دو طرف کلاه <Files size={13} />
                </button>
              )}
            </div>
            <div className="active-print-heading">
              <strong>طرح {activeSlot === 'hood.both' ? 'دو طرف کلاه' : s.name}</strong>
              <span>هر محل، فایل و اندازهٔ مستقل</span>
            </div>
            <label className={`upload-box art-upload ${current ? 'has-art' : ''}`}>
              <Upload />
              <strong>
                {pending
                  ? 'دارم فایل اصلی رو روی سرور ذخیره می‌کنم…'
                  : current
                    ? 'جایگزین کردن فایل این محل'
                    : 'طرح این محل رو انتخاب کن'}
              </strong>
              <span>PNG، JPG یا WebP · فایل اصلی تا ۱۰ مگابایت</span>
              <input
                ref={inputRef}
                disabled={pending}
                aria-label={`بارگذاری طرح ${activeSlot === 'hood.both' ? 'دو طرف کلاه' : s.name}`}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={upload}
              />
            </label>
            {error && (
              <p role="alert" className="error">
                {error}
              </p>
            )}
            {entries.length > 0 && (
              <div className="reuse-prints">
                <small>یا از فایل‌های همین لباس استفاده کن</small>
                <div>
                  {entries
                    .filter(([id]) => !targets.includes(id))
                    .map(([id, p]) => (
                      <button
                        key={id}
                        disabled={pending}
                        aria-label={`استفاده از طرح ${parts[slots[id].part]} ${slots[id].name}`}
                        onClick={() => placeAsset(p)}
                      >
                        <img src={p.previewUrl} alt="" />
                        <span>
                          {parts[slots[id].part]} · {slots[id].name}
                        </span>
                      </button>
                    ))}
                </div>
              </div>
            )}
            {current && (
              <>
                <div className="art-file-info">
                  <span>
                    <Check size={15} />
                    <b dir="auto">{current.fileName}</b>
                  </span>
                  <button className="text-link" disabled={pending} onClick={remove}>
                    <Trash2 size={15} />
                    حذف طرح{targets.length === 2 ? ' دو طرف' : ''}
                  </button>
                </div>
                <div className="cm-size-panel">
                  <div>
                    <span>اندازهٔ چاپ، به سانتی‌متر</span>
                    <strong>
                      {s.fixedFrame
                        ? frameLabel(s)
                        : `${fa(dimensions.widthCm)} × ${fa(dimensions.heightCm)}`}
                    </strong>
                  </div>
                  {!s.fixedFrame && (
                    <>
                      <label>
                        عرض چاپ (سانتی‌متر)
                        <input
                          aria-label="عرض چاپ به سانتی‌متر"
                          type="number"
                          min="0.5"
                          max={dimensions.maxWidthCm}
                          step="0.01"
                          value={dimensions.widthCm}
                          onChange={(e) => resize(Number(e.target.value))}
                        />
                      </label>
                      <input
                        aria-label="تنظیم عرض چاپ"
                        type="range"
                        min="0.5"
                        max={dimensions.maxWidthCm}
                        step="0.01"
                        value={dimensions.widthCm}
                        onChange={(e) => resize(Number(e.target.value))}
                      />
                    </>
                  )}
                  <small>
                    {s.fixedFrame
                      ? `کادر ثابت ${frameLabel(s)} سانتی‌متر. تصویر با حفظ نسبت در مرکز جا می‌گیرد. ابعاد خود تصویر: ${fa(dimensions.widthCm)} × ${fa(dimensions.heightCm)} سانتی‌متر. فضای خالی چاپ نمی‌شود.`
                      : 'ارتفاع با نسبت فایل اصلی محاسبه می‌شود؛ تصویر کشیده یا بریده نمی‌شود.'}
                  </small>
                  <span className="original-file-status">
                    <Check size={13} />
                    فایل اصلی روی سرور ذخیره شد ·{' '}
                    <b dir="ltr">
                      {current.width} × {current.height} px
                    </b>
                  </span>
                  {current.width / (dimensions.widthCm / 2.54) < 150 && (
                    <p className="art-resolution-note">
                      وضوح این فایل در اندازهٔ انتخابی پایین است؛ برای نتیجهٔ بهتر فایل بزرگ‌تری بفرست.
                    </p>
                  )}
                </div>
              </>
            )}
          </fieldset>
          <label className="print-note-label">
            توضیحات چاپ <span>همراه سفارش ارسال می‌شود</span>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength="1000"
              rows="3"
              placeholder="مثلاً پس‌زمینهٔ سفید چاپ نشه…"
            />
          </label>
          {count > 0 && (
            <div className="design-selection-list">
              <h3>انتخاب‌های تو، با همهٔ جزئیات</h3>
              {entries.map(([id, p]) => (
                <div key={id}>
                  <img src={p.previewUrl} alt="" />
                  <span>
                    <b>
                      {parts[slots[id].part]} · {slots[id].name}
                    </b>
                    <small>
                      {fa(p.widthCm)} × {fa(p.heightCm)} سانتی‌متر
                    </small>
                  </span>
                  <button
                    className="text-link"
                    onClick={() => {
                      chooseSlot(id);
                      jump(settingsRef);
                    }}
                  >
                    ویرایش
                  </button>
                </div>
              ))}
            </div>
          )}
          <PriceBreakdown value={price} explain={false} />
          <div className="print-purchase">
            <div>
              <span>
                جمع {model.name} با چاپ ·{' '}
                {available ? `${fa(available)} عدد موجود` : 'این رنگ و سایز فعلاً ناموجود است'}
              </span>
              <strong>
                {money(price.unitTotal)} <small>تومان</small>
              </strong>
            </div>
            <button className="button" disabled={!count || pending || !available} onClick={save}>
              {initialDesign ? 'ذخیرهٔ تغییرات' : 'افزودن طرح‌ها به سبد'} <ArrowLeft size={18} />
            </button>
          </div>
          {!count && <p className="upload-first-note">حداقل برای یک محل، طرح انتخاب کن.</p>}
        </div>
      </section>
      <section className="wrap print-guides" aria-label="راهنمای چاپ دلخواه">
        <div className="print-guides-heading">
          <span className="eyebrow">قبل از اینکه طرحت جون بگیره</span>
          <h2>از انتخاب طرح تا چاپِ قشنگ</h2>
          <p>فایل اصلی، اندازه و محل هر طرح کنار هم به چاپخانه می‌رسند.</p>
        </div>
        <div className="print-guide-grid">
          <article className="print-guide-card">
            <span className="guide-number">۰۱</span>
            <Image />
            <h3>فایل اصلی، با کیفیت خودش</h3>
            <p>
              PNG شفاف برای طرح بدون کادر مناسب‌تر است. فایل JPG پس‌زمینه‌اش را حفظ می‌کند. فایل اصلی تا ۱۰
              مگابایت، بدون فشرده‌سازی مجدد روی سرور ذخیره می‌شود؛ پیش‌نمایش نسخهٔ سبک جداگانه دارد.
            </p>
            <p>نام فایل، تعداد پیکسل، حجم، اثر انگشت فایل و وضوح چاپ نیز همراه سفارش ثبت می‌شوند.</p>
          </article>
          <article className="print-guide-card">
            <span className="guide-number">۰۲</span>
            <Ruler />
            <h3>جای مشخص، اندازهٔ مشخص</h3>
            <p>
              چاپ اصلی جلو و پشت کادر ثابت {frameLabel()} سانتی‌متر دارد. تصویر داخل آن با حفظ نسبت قرار
              می‌گیرد. برای محل‌های کوچک‌تر، عرض را انتخاب کن و ارتفاع با نسبت فایل محاسبه می‌شود. پشت لباس
              فقط وسط است؛ آستین‌ها بالا، وسط و پایین دارند.
              {kind === 'hoodies' && ' هودی بدون بند، چاپ جیب و سه محل کلاه هم دارد.'}
            </p>
            <p>{calibration.notice} روی درز و جیب، امکان اجرا پیش از تولید بررسی می‌شود.</p>
          </article>
          <article className="print-guide-card size-guide-card" id="print-size-guide">
            <span className="guide-number">۰۳</span>
            <Ruler />
            <h3>یه سایز راحت برای تو</h3>
            <p style={{ whiteSpace: 'pre-line' }}>
              {model.sizeGuide || 'برای راهنمایی دربارهٔ اندازهٔ این لباس با ما در تماس باش.'}
            </p>
          </article>
          <article className="print-guide-card">
            <span className="guide-number">۰۴</span>
            <Heart />
            <h3>از انتخاب تا تأیید چاپ</h3>
            <p>
              جزئیات کامل را در سبد و رسید می‌بینی. مبلغ در سرور دوباره بررسی می‌شود؛ بعد از ورود یا ساخت حساب
              می‌توانی سفارش را پرداخت کنی. فایل و امکان اجرای چاپ پیش از تولید بررسی می‌شوند. {model.care}
            </p>
            <Link href="/contact/" className="text-link">
              برای سؤال دربارهٔ چاپ <ArrowLeft size={15} />
            </Link>
          </article>
          <PrintCostGuide pricing={pricing} kind={kind} />
        </div>
      </section>
    </>
  );
}

function PrintCostGuide({ pricing, kind }) {
  return (
    <article className="print-guide-card print-cost-guide">
      <span className="guide-number">۰۵</span>
      <Ruler />
      <h3>هزینهٔ چاپ چطور حساب می‌شه؟</h3>
      <p>
        قیمت نهایی، قیمت لباس خام به‌علاوهٔ هزینهٔ تمام محل‌های دارای طرح است. هر محل جداگانه حساب می‌شود؛
        جایگزین کردن فایل همان محل هزینهٔ اضافه ندارد. همهٔ مبلغ‌ها به تومان‌اند.
      </p>
      <p>
        {pricing.mode === 'area'
          ? `عرض × ارتفاع کادر چاپ × ${money(pricing.ratePerCm2)} تومان برای هر سانتی‌متر مربع. کادر چاپ اصلی ${frameLabel()} سانتی‌متر است.`
          : `چاپ اصلی جلو و پشت، هر کدام ${money(pricing.mainPrint)} تومان؛ چاپ تا ۱۰ سانتی‌متر ${money(pricing.smallPrint)} تومان؛ ${kind === 'hoodies' ? 'هر سمت کلاه ' + money(pricing.hoodPrint) + ' تومان. ' : ''}چاپ‌های بزرگ‌تر روی ${kind === 'hoodies' ? 'جیب و ' : ''}آستین بر اساس مساحت × ${money(pricing.ratePerCm2)} تومان حساب می‌شوند.`}
      </p>
      <div className="print-cost-parts">
        {Object.entries(parts)
          .filter(([id]) => kind === 'hoodies' || id !== 'hood')
          .map(([partId, name]) => (
            <details key={partId}>
              <summary>{name}</summary>
              <ul>
                {slotIds(kind, partId).map((id) => {
                  const slot = slots[id],
                    charge = printCharge(
                      productionPlacement(
                        id,
                        { widthCm: slot.maxWidthCm },
                        { width: slot.maxWidthCm, height: slot.maxHeightCm },
                      ),
                      pricing,
                    );
                  return (
                    <li key={id}>
                      <span>
                        {slot.name}
                        <small>
                          کادر {slot.fixedFrame ? 'ثابت' : 'حداکثر'} {fa(slot.maxWidthCm)} ×{' '}
                          {fa(slot.maxHeightCm)} سانتی‌متر
                        </small>
                      </span>
                      <b>
                        {charge.method !== 'area'
                          ? `${money(charge.amountToman)} تومان`
                          : pricing.mode === 'fixed'
                            ? `تا ۱۰ سانت: ${money(pricing.smallPrint)} تومان؛ بزرگ‌تر: عرض × ارتفاع × ${money(pricing.ratePerCm2)} تومان`
                            : `عرض × ارتفاع × ${money(pricing.ratePerCm2)} تومان`}
                      </b>
                    </li>
                  );
                })}
              </ul>
            </details>
          ))}
      </div>
      {kind === 'hoodies' && <p>«دو طرف کلاه» دو محل چاپ مستقل است و هزینهٔ هر دو سمت به جمع اضافه می‌شود.</p>}
    </article>
  );
}
