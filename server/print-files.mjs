import { randomBytes, createHash } from 'node:crypto';
import { and, eq, exists, or } from 'drizzle-orm';
import { claims, print_assets, print_requests } from './db/schema.js';
import { specVersion, calibration } from '../shared/print-spec.js';
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const fail = (message, status = 400) => {
  throw Object.assign(new Error(message), { status });
};
const text = (value, max = 600) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const idPattern = /^[a-f0-9]{32}$/;
function jpegOrientation(bytes, start, end) {
  try {
    if (bytes.toString('ascii', start, start + 6) !== 'Exif\0\0') return 1;
    const base = start + 6,
      little = bytes.toString('ascii', base, base + 2) === 'II';
    if (!little && bytes.toString('ascii', base, base + 2) !== 'MM') return 1;
    const u16 = (n) => {
      if (n < base || n + 2 > end) throw Error();
      return little ? bytes.readUInt16LE(n) : bytes.readUInt16BE(n);
    };
    const u32 = (n) => {
      if (n < base || n + 4 > end) throw Error();
      return little ? bytes.readUInt32LE(n) : bytes.readUInt32BE(n);
    };
    if (u16(base + 2) !== 42) return 1;
    const ifd = base + u32(base + 4),
      count = u16(ifd);
    for (let i = 0; i < Math.min(count, 1000); i++) {
      const entry = ifd + 2 + i * 12;
      if (u16(entry) === 274 && u16(entry + 2) === 3 && u32(entry + 4) === 1) {
        const n = u16(entry + 8);
        return n >= 1 && n <= 8 ? n : 1;
      }
    }
  } catch {}
  return 1;
}
export function imageInfo(bytes) {
  let width,
    height,
    mime,
    extension,
    exifOrientation = 1;
  if (
    bytes.length > 32 &&
    bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) &&
    bytes.toString('ascii', 12, 16) === 'IHDR'
  ) {
    width = bytes.readUInt32BE(16);
    height = bytes.readUInt32BE(20);
    mime = 'image/png';
    extension = 'png';
  } else if (
    bytes.length > 30 &&
    bytes.toString('ascii', 0, 4) === 'RIFF' &&
    bytes.toString('ascii', 8, 12) === 'WEBP'
  ) {
    const type = bytes.toString('ascii', 12, 16);
    mime = 'image/webp';
    extension = 'webp';
    if (type === 'VP8X') {
      width = bytes.readUIntLE(24, 3) + 1;
      height = bytes.readUIntLE(27, 3) + 1;
    } else if (type === 'VP8 ' && bytes[23] === 157 && bytes[24] === 1 && bytes[25] === 42) {
      width = bytes.readUInt16LE(26) & 16383;
      height = bytes.readUInt16LE(28) & 16383;
    } else if (type === 'VP8L' && bytes[20] === 47) {
      const n = bytes.readUInt32LE(21);
      width = (n & 16383) + 1;
      height = ((n >>> 14) & 16383) + 1;
    }
  } else if (bytes.length > 4 && bytes[0] === 255 && bytes[1] === 216) {
    mime = 'image/jpeg';
    extension = 'jpg';
    let offset = 2;
    while (offset + 4 < bytes.length) {
      if (bytes[offset++] !== 255) break;
      while (bytes[offset] === 255) offset++;
      const marker = bytes[offset++];
      if (marker === 217 || marker === 218) break;
      if (marker === 1 || (marker >= 208 && marker <= 215)) continue;
      const length = bytes.readUInt16BE(offset);
      if (length < 2 || offset + length > bytes.length) break;
      if (marker === 225) exifOrientation = jpegOrientation(bytes, offset + 2, offset + length);
      if ([192, 193, 194, 195, 197, 198, 199, 201, 202, 203, 205, 206, 207].includes(marker) && length >= 8) {
        height = bytes.readUInt16BE(offset + 3);
        width = bytes.readUInt16BE(offset + 5);
      }
      offset += length;
    }
  }
  if (!width || !height || width > 20000 || height > 20000 || width * height > 100000000)
    fail('تصویر معتبر PNG، JPG یا WebP با حداکثر ۱۰۰ مگاپیکسل انتخاب کن.');
  const sourcePixelWidth = width,
    sourcePixelHeight = height;
  if (exifOrientation >= 5) [width, height] = [height, width];
  return { width, height, mime, extension, sourcePixelWidth, sourcePixelHeight, exifOrientation };
}
export function decodeImage(data, maxBytes) {
  if (typeof data !== 'string') fail('فایل اصلی طرح موجود نیست.');
  const match = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(data);
  if (!match) fail('فرمت فایل تصویر معتبر نیست.');
  const bytes = Buffer.from(match[2], 'base64');
  if (bytes.length > maxBytes) fail('حجم فایل بیشتر از حد مجاز است.', 413);
  const info = imageInfo(bytes);
  if (info.mime !== `image/${match[1]}`) fail('نوع فایل با محتوای آن مطابقت ندارد.');
  return { bytes, info };
}
export function printFiles(store) {
  async function loadAsset(id, owner, user) {
    if (!idPattern.test(id || '')) fail('شناسه فایل معتبر نیست.');
    const [row] = await store.db.select({ record: print_assets.record })
      .from(print_assets).where(eq(print_assets.id, id));
    const record = row?.record;
    if (
      !record ||
      ((record.owner !== owner || (await store.hasClaim('asset', id))) &&
        user?.role !== 'admin' &&
        !(await store.claimed('asset', id, user?.id)))
    )
      fail('فایل اصلی پیدا نشد؛ طرح را دوباره بارگذاری کن.', 404);
    return record;
  }

  async function upload(body, owner, user) {
    const original = decodeImage(body.original, 10 * 1024 * 1024);
    const preview = decodeImage(body.preview, 750000);
    const id = randomBytes(16).toString('hex');
    const fileName =
      text(body.fileName, 180).replace(/[\x00-\x1f\\/]/g, '_') || `artwork.${original.info.extension}`;
    const record = {
      id,
      owner,
      fileName,
      ...original.info,
      bytes: original.bytes.length,
      sha256: hash(original.bytes),
      createdAt: new Date().toISOString(),
      originalFile: `${id}.${original.info.extension}`,
      previewFile: `${id}.preview.${preview.info.extension}`,
      originalUrl: `/api/print-assets/${id}/original`,
      previewUrl: `/api/print-assets/${id}/preview`,
    };
    await store.transaction(async () => {
      await store.db.insert(print_assets).values({
        id, owner, record, original: original.bytes, preview: preview.bytes,
      });
      if (user) await store.claim('asset', id, user.id);
    }, 'print-upload:' + id);
    const { owner: ignored, originalFile, previewFile, ...publicRecord } = record;
    return publicRecord;
  }

  async function download(id, kind, owner, user, res) {
    const asset = await loadAsset(id, owner, user);
    const original = kind === 'original';
    const [row] = await store.db.select({ bytes: original ? print_assets.original : print_assets.preview })
      .from(print_assets).where(eq(print_assets.id, id));
    if (!row) fail('فایل اصلی پیدا نشد؛ طرح را دوباره بارگذاری کن.', 404);
    const { bytes } = row;
    res.writeHead(200, {
      'Content-Type': original ? asset.mime : imageInfo(bytes).mime,
      'Content-Disposition': `${original ? 'attachment' : 'inline'}; filename="artwork.${original ? asset.extension : 'webp'}"; filename*=UTF-8''${encodeURIComponent(original ? asset.fileName : 'preview.webp')}`,
    });
    return res.end(bytes);
  }

  async function legacyCreate(body, owner, user, quote) {
    if (!/^[a-zA-Z0-9-]{12,80}$/.test(body.idempotencyKey || '')) fail('شناسه ارسال معتبر نیست.');
    if (body.confirmed !== true) fail('ابتدا جزئیات درخواست چاپ را تأیید کن.');
    const customer = {
      name: text(body.customer?.name, 80),
      phone: text(body.customer?.phone, 30),
      note: text(body.customer?.note, 1000),
    };
    if (!customer.name || !/^\+?[0-9۰-۹٠-٩ ()-]{7,30}$/.test(customer.phone))
      fail('نام و شماره تماس معتبر را وارد کن.');
    if (!Array.isArray(body.items) || !body.items.length || body.items.length > 30)
      fail('سبد باید بین ۱ تا ۳۰ محصول داشته باشد.');
    const result = await store.transaction(async () => {
      const idemHash = hash(`${owner}:${body.idempotencyKey}`);
      const orderId = `LS-${idemHash.slice(0, 16).toUpperCase()}`;
      const requestHash = hash(JSON.stringify(body));
      const [previous] = await store.db.select({ receipt: print_requests.receipt })
        .from(print_requests).where(eq(print_requests.id, orderId));
      if (previous) {
        if (previous.receipt.owner !== owner || previous.receipt.requestHash !== requestHash)
          fail('این شناسه قبلاً با جزئیات متفاوت استفاده شده است.', 409);
        if (user && !(await store.hasClaim('order', orderId))) await store.claim('order', orderId, user.id);
        return previous.receipt;
      }
      // Legacy requests and checkout use the same inventory and pricing. A replay
      // still gets its original snapshot, even after the catalogue changes.
      const {items, totals, pricing, shippingPolicy} = await quote(body);
      const order = {
        id: orderId,
        printTicketUrl: `/api/orders/${orderId}/print`,
        owner,
        schemaVersion: 3,
        specVersion,
        createdAt: new Date().toISOString(),
        status: 'pending_print_review',
        paymentStatus: 'not_paid',
        productionApproved: false,
        customer,
        customerConfirmedAt: new Date().toISOString(),
        items,
        totals,
        shippingPolicy,
        pricingPolicy: pricing,
        production: {
          measurementUnit: 'cm',
          approvalRequired: true,
          method: 'to_be_confirmed',
          colorMatching: 'requires_confirmation',
          calibration: { ...calibration },
        },
        requestHash,
      };
      await store.db.insert(print_requests).values({ id: order.id, owner, receipt: order });
      if (user) await store.claim('order', order.id, user.id);
      return order;
    });
    const { owner: ignored, requestHash, ...receipt } = result;
    return receipt;
  }

  async function legacyOrders(owner, user, id) {
    const matchingClaim = store.db.select({ id: claims.resource_id }).from(claims)
      .where(and(eq(claims.resource_type, 'order'), eq(claims.resource_id, print_requests.id),
        eq(claims.customer_id, user?.id || '')));
    const candidates = await store.db.select({ receipt: print_requests.receipt }).from(print_requests)
      .where(and(id ? eq(print_requests.id, id) : undefined, user?.role === 'admin'
        ? undefined
        : or(eq(print_requests.owner, owner), exists(matchingClaim))));
    const orders = [];
    for (const { receipt: order } of candidates) {
      if (
        user?.role === 'admin' ||
        (order.owner === owner && !(await store.hasClaim('order', order.id))) ||
        (await store.claimed('order', order.id, user?.id))
      ) {
        const { owner: ignored, requestHash, ...receipt } = order;
        orders.push(receipt);
      }
    }
    if (id && !orders.length) fail('درخواست چاپ پیدا نشد.', 404);
    return id
      ? orders[0]
      : [...orders, ...(user ? await store.orders(user.id) : [])].sort((a, b) =>
          b.createdAt.localeCompare(a.createdAt),
        );
  }
  async function claimLegacy(owner, customerId) {
    await store.transaction(async () => {
      for (const [table, type] of [[print_assets, 'asset'], [print_requests, 'order']]) {
        const records = await store.db.select({ id: table.id }).from(table).where(eq(table.owner, owner));
        for (const { id } of records) {
          if (!(await store.hasClaim(type, id))) await store.claim(type, id, customerId);
        }
      }
    }, 'print-claim:' + owner);
  }

  return { loadAsset, upload, download, legacyCreate, legacyOrders, claimLegacy };
}
