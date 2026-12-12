const escape = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
export function printTicket(order, { local = false } = {}) {
  const status = {
    pending_manual_payment: 'منتظر دریافت وجه خارج از سایت',
    pending_review: 'در انتظار بررسی',
    pending_print_review: 'در انتظار بررسی چاپ',
    awaiting_payment: 'آمادهٔ پرداخت',
    paid: 'پرداخت موفق',
    processing: 'در حال آماده‌سازی',
    shipped: 'ارسال شده',
    completed: 'تکمیل شده',
    cancelled: 'لغو شده',
    paid_stock_issue: 'پرداخت شده؛ نیازمند پیگیری موجودی',
  };
  const amount = (n) => (n == null ? 'تعیین نشده' : `${escape(n.toLocaleString('fa-IR'))} تومان`);
  const assetUrl = (p, type) =>
    local
      ? `../${p[type === 'original' ? 'sourceFile' : 'previewFile']}`
      : p[type === 'original' ? 'originalUrl' : 'previewUrl'];
  function placementRow(p) {
    const offset = p.centerOffsetCm;
    return `<tr><td><img src="${escape(assetUrl(p, 'preview'))}" alt="طرح"><small><a href="${escape(assetUrl(p, 'original'))}">${escape(p.fileName)}</a></small></td>
   <td>${escape(p.partName)} · ${escape(p.positionName)}<br>
   ${p.printFrameCm ? `کادر چاپ ${escape(p.printFrameCm.width)} × ${escape(p.printFrameCm.height)} سانتی‌متر<br>` : ''}عرض تصویر ${escape(p.widthCm)} × ارتفاع ${escape(p.heightCm)} سانتی‌متر
   ${p.rotationDegrees != null ? `<br>زاویه ${escape(p.rotationDegrees)} درجه` : ''}
   ${p.keepAspectRatio ? '<br>حفظ نسبت' : ''}${p.crop === 'none' ? ' · بدون برش' : ''}
   ${p.background === 'preserve-original' ? '<br>پس‌زمینه فایل اصلی حفظ شود. یادداشت مشتری بررسی شود.' : ''}</td>
   <td>${escape(p.anchor)}<br>${offset ? `<bdi>x: ${escape(offset.x)} cm · y: ${escape(offset.y)} cm</bdi><br>+x به چپ پوشنده · +y به سمت پایین لباس` : 'فاصله از مبدأ باید پیش از تولید تأیید شود.'}</td>
   <td><bdi>${escape(p.pixelWidth)} × ${escape(p.pixelHeight)} px</bdi><br><bdi>${escape(p.effectiveDpi)} DPI · ${escape(p.bytes)} bytes</bdi><small>SHA-256: <bdi>${escape(p.sha256)}</bdi></small></td></tr>`;
  }
  function customDetails(c, pricing) {
    const measurements = c.garmentMeasurementsCm;
    return `<p>${c.hoodDrawstrings === false ? 'هودی بدون بند · ' : ''}${c.placements.length} محل چاپ</p>
  ${c.sizeGuide ? `<p class="note">راهنمای سایز — ${escape(c.sizeGuide)}</p>` : ''}
  ${!c.sizeGuide && measurements?.chestWidth && measurements.length ? `<p>${measurements.status === 'reference_only' ? 'اندازه‌های مرجع سفارش قدیمی، نیازمند تأیید · ' : ''}عرض سینه ${escape(measurements.chestWidth)}، قد ${escape(measurements.length)} سانتی‌متر</p>` : ''}
  ${c.note ? `<p class="note">توضیحات چاپ — ${escape(c.note)}</p>` : ''}
  <table><thead><tr><th>فایل اصلی</th><th>محل و ابعاد چاپ</th><th>مرکز طرح و مبدأ اندازه‌گیری</th><th>اطلاعات فایل</th></tr></thead><tbody>${c.placements.map(placementRow).join('')}</tbody></table>
  ${c.specVersion ? `<small>نسخه مشخصات <bdi>${escape(c.specVersion)}</bdi></small>` : ''}
  ${c.calibration?.version ? `<small>کالیبراسیون <bdi>${escape(c.calibration.version)}</bdi></small>` : ''}
  ${c.calibration?.notice ? `<small>${escape(c.calibration.notice)}</small>` : ''}
  ${pricing ? `<p>قیمت لباس خام ${amount(pricing.basePrice)} · مجموع چاپ هر واحد ${amount(pricing.printing)}</p><ul>${pricing.charges.map((c) => `<li>${escape(c.label)} · ${escape(c.widthCm)} × ${escape(c.heightCm)} سانتی‌متر · ${escape(c.areaCm2)} سانتی‌متر مربع · ${amount(c.amountToman)}${c.ratePerCm2 != null ? ` · نرخ ${amount(c.ratePerCm2)} در سانتی‌متر مربع` : ''}</li>`).join('')}</ul>` : ''}`;
  }
  function itemCard(i) {
    const color = i.custom?.color || i.color;
    const sku = i.custom?.model?.sku || i.sku;
    const print = i.includedPrint;
    const details = [
      sku && sku !== 'EXTERNAL' && `کد کالا <bdi>${escape(sku)}</bdi>`,
      color?.name && color.name !== '—' && `رنگ ${escape(color.name)}`,
      i.custom && color?.hex && `<bdi>${escape(color.hex)}</bdi>`,
    ]
      .filter(Boolean)
      .join(' · ');
    return `<article><h2>${escape(i.custom?.model?.name || i.name)}${i.size && i.size !== '—' ? ` · ${escape(i.size)}` : ''} · تعداد ${escape(i.qty)}</h2>
  ${details ? `<p>${details}</p>` : ''}
  ${i.custom ? customDetails(i.custom, i.pricing) : print?.includedInPrice === true ? `<p>هزینهٔ چاپ${print.widthCm > 0 && print.heightCm > 0 ? ` در کادر ${escape(print.widthCm)} × ${escape(print.heightCm)} سانتی‌متر` : ''} در قیمت محصول لحاظ شده است.</p>` : ''}
  <p>مبلغ هر واحد ${amount(i.unitPrice)}</p></article>`;
  }
  const custom = order.items.some((i) => i.custom);
  const address = order.customer.address;
  const title = custom ? 'برگهٔ بررسی و آماده‌سازی چاپ' : 'برگهٔ سفارش';
  return `<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} ${escape(order.id)}</title><style>body{font:14px/2 Tahoma,sans-serif;color:#453650;background:#fcfafc;max-width:1100px;margin:30px auto;padding:20px}h1,h2{color:#82579c}header,article{background:white;border:1px solid #dfcce9;border-radius:16px;padding:20px;margin-bottom:20px}table{border-collapse:collapse;width:100%;font-size:12px}td,th{border:1px solid #e5d5ee;padding:10px;text-align:right;vertical-align:top}img{width:90px;height:100px;object-fit:contain;background:#eee6f3}small{display:block;overflow-wrap:anywhere}bdi{direction:ltr;display:inline-block}a{color:#82579c}.note{white-space:pre-wrap;overflow-wrap:anywhere}.status{background:#f1e5fa;padding:12px;border-radius:10px}@media print{body{margin:0;padding:0;background:white}article{break-inside:avoid}a{color:inherit}}</style>
<header><h1>${title}</h1><p>کد <bdi>${escape(order.id)}</bdi> · <bdi>${escape(order.orderDate || order.createdAt)}</bdi></p>
<p>${escape(order.customer.name)} · <bdi>${escape(order.customer.phone)}</bdi></p>
${address ? `<p>نشانی — ${escape([address.province, address.city, address.street].filter(Boolean).join('، '))}${address.postalCode ? ` · کدپستی <bdi>${escape(address.postalCode)}</bdi>` : ''}</p>` : ''}
${order.customer.note ? `<p class="note">یادداشت سفارش — ${escape(order.customer.note)}</p>` : ''}
<p class="status">${escape(status[order.status] || order.status)} · ${order.paymentStatus === 'paid' ? 'پرداخت تأییدشده' : 'پرداخت نشده'}${order.paymentReference ? ` · مرجع پرداخت ${escape(order.paymentReference)}` : ''}
${custom ? ` · ${order.productionApproved ? 'اجرای سفارش تأیید شده' : 'مجوز تولید صادر نشده'}<br>تمام اندازه‌ها به سانتی‌متر هستند. راست و چپ از دید پوشندهٔ لباس است.` : ''}</p>
${custom && order.production?.approvalNote ? `<p class="note">تأیید تولید — ${escape(order.production.approvalNote)}</p>` : ''}
${order.trackingCode ? `<p>کد پیگیری ${escape(order.trackingCode)}</p>` : ''}</header>
${order.items.map(itemCard).join('')}
<footer>جمع محصولات ${amount(order.totals.baseProducts)}${custom || order.totals.printingSurcharge > 0 ? ` · چاپ ${amount(order.totals.printingSurcharge)}` : ''} · ارسال ${order.shippingPolicy?.mode === 'recipient' ? 'پرداخت توسط مشتری به حمل‌کننده' : amount(order.totals.shipping)} · مبلغ نهایی ${amount(order.totals.finalTotal)}</footer></html>`;
}
