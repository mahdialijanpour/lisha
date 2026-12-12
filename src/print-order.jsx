import React from 'react';
import { slots, views, productionPlacement } from '../shared/print-spec';
import { PriceBreakdown } from './pricing-ui';
import { fa } from './data';
import { PhotoGarment } from './photo-print-viewer';

function normalized(custom) {
  if (custom?.placements)
    return {
      ...custom,
      color: custom.color?.hex,
      colorName: custom.color?.name,
      prints: Object.fromEntries(
        custom.placements.map((p) => [
          p.slotId,
          { ...p, width: p.pixelWidth, height: p.pixelHeight, snapshot: true },
        ]),
      ),
    };
  return custom;
}
function placementsOf(custom) {
  if (custom?.placements) return custom.placements;
  return Object.entries(custom?.prints || {})
    .filter(([id, p]) => slots[id] && p.assetId)
    .map(([id, p]) => productionPlacement(id, p, { ...p, id: p.assetId }, custom.offsets));
}
export function CartPrintPhoto({ custom, size }) {
  const c = normalized(custom),
    placements = placementsOf(custom),
    view = placements.some((p) => p.view === 'front') ? 'front' : placements[0]?.view || 'front';
  return <PhotoGarment kind={c.kind} color={c.color} size={size} prints={c.prints} view={view} compact />;
}
export function PrintSpecList({ custom, compact = false }) {
  const placements = placementsOf(custom);
  if (!placements.length)
    return (
      <p className="photo-print-summary-note">
        این طرح قدیمی است؛ فایل اصلی و محل‌های جدید را در طراح لباس انتخاب کن.
      </p>
    );
  return (
    <div className="print-spec-list">
      {placements.map((p) => (
        <div className="print-spec-row" key={p.slotId}>
          <img src={p.previewUrl} alt={`طرح ${p.partName} ${p.positionName}`} />
          <div>
            <b>
              {p.partName} · {p.positionName}
            </b>
            <span>
              {p.printFrameCm
                ? `کادر چاپ ${fa(p.printFrameCm.width)} × ${fa(p.printFrameCm.height)} سانتی‌متر`
                : `عرض ${fa(p.widthCm)} × ارتفاع ${fa(p.heightCm)} سانتی‌متر`}
            </span>
            {p.printFrameCm && (
              <small>
                خود تصویر: {fa(p.widthCm)} × {fa(p.heightCm)} سانتی‌متر · وسط کادر، بدون کشیدگی
              </small>
            )}
            {p.centerOffsetCm ? (
              <small>
                مرکز طرح {fa(Math.abs(p.centerOffsetCm.x))} سانتی‌متر{' '}
                {p.centerOffsetCm.x < 0 ? 'راست' : p.centerOffsetCm.x > 0 ? 'چپ' : 'از محور وسط'} و{' '}
                {fa(Math.abs(p.centerOffsetCm.y))} سانتی‌متر {p.centerOffsetCm.y < 0 ? 'بالاتر' : 'پایین‌تر'}{' '}
                از {p.anchor}
              </small>
            ) : (
              <small>فاصله از مبدأ باید پیش از تولید تأیید شود.</small>
            )}
            <small dir="auto">{p.fileName}</small>
            {!compact && (
              <>
                <small>
                  <b dir="ltr">
                    {p.pixelWidth} × {p.pixelHeight} px · {p.effectiveDpi} DPI
                  </b>{' '}
                  · {fa(Math.round(p.bytes / 1024))} کیلوبایت
                </small>
                <a href={p.originalUrl} download>
                  دریافت فایل اصلی
                </a>
              </>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
export function OrderReview({ items }) {
  return (
    <div className="print-review-list">
      {items.map((item, index) => {
        const c = normalized(item.custom),
          placements = placementsOf(item.custom),
          viewIds = [...new Set(placements.map((p) => p.view))];
        const included = !c && item.includedPrint?.includedInPrice === true ? item.includedPrint : null;
        const color = c?.colorName || item.color?.name || item.colorName,
          sku = c?.model?.sku || item.sku;
        return (
          <article key={item.key || item.line || index} className="print-review-item">
            <h3>{c?.model?.name || item.name}</h3>
            <p className="print-review-meta">
              {item.size && item.size !== '—' && (
                <>
                  سایز <b dir="auto">{item.size}</b> ·{' '}
                </>
              )}
              تعداد {fa(item.qty)}
              {color && color !== '—' && <> · {color}</>}
              {c?.color && (
                <>
                  {' '}
                  <small dir="ltr">{c.color}</small>
                </>
              )}
              {sku && sku !== 'EXTERNAL' && (
                <>
                  {' '}
                  · <small dir="ltr">{sku}</small>
                </>
              )}
              {c && <> · {fa(placements.length)} محل چاپ</>}
            </p>
            {included && (
              <p className="included-print-note">
                هزینهٔ چاپ
                {included.widthCm > 0 && included.heightCm > 0 && (
                  <>
                    {' '}
                    در کادر {fa(included.widthCm)} × {fa(included.heightCm)} سانتی‌متر
                  </>
                )}{' '}
                در قیمت محصول لحاظ شده است.
              </p>
            )}
            {c && item.pricing && <PriceBreakdown value={item.pricing} qty={item.qty} explain={false} />}
            {c && (
              <>
                {c.sizeGuide && <p className="print-note">راهنمای سایز — {c.sizeGuide}</p>}
                <div className="photo-review-grid">
                  {viewIds.map((view) => (
                    <figure key={view}>
                      <PhotoGarment
                        kind={c.kind}
                        size={item.size}
                        color={c.color}
                        prints={c.prints}
                        view={view}
                      />
                      <figcaption>نمای {views[view]}</figcaption>
                    </figure>
                  ))}
                </div>
                <PrintSpecList custom={item.custom} />
                {c.note && <p className="print-note">توضیحات چاپ — {c.note}</p>}
                {c.calibration?.notice && <p className="photo-print-summary-note">{c.calibration.notice}</p>}
              </>
            )}
          </article>
        );
      })}
    </div>
  );
}
