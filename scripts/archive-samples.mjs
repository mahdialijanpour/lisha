// Explicit, reversible cleanup of untouched rows from the retired demo installer.
// No writes unless --apply or --restore is specified. Never invoked on startup.
import '../server/env.mjs';
import { createHash, randomUUID } from 'node:crypto';
import { connect } from '../server/db/connection.mjs';

const products = new Set([
  '5aacfe796d75dc5de6224ee4f9003d69848229e4d756f723fd052a0ffc3b1268',
  '66ed7e12e7969b4cd9d77779280e471ae0310376a833508327549a8db9a88c13',
  '4208420d2b598a63b12f2f126266a875a1e206c712b9adffde7480057453e723',
  'a9d6dd890e75d9862da97e657a9df0ccf64659540ac3ecd5d649e1b4b24101a1',
  '2c236c2d87a8272f818538b943c5375f6ec576427de0174237b4cf1085eca4f5',
  '27e1b6c9f7f0f0808a795c01a9cd53a84b0e4aba16a4e2b1ed2d0fe3fef9269f',
  'eab20773bfffc6a97de367529ed24fa69515203486556ec4a6326725558e57a9',
  'ed41aa08ece151d73626121ad32c32d9d3e3bca04b5d600cce957e8c13ba2d6e',
  '320ae6f140867a89176f42bb405fb4ccdee4d7f7f9f317bf720d93cbee1802a9',
]);
const categories = new Set([
  '583335eed3458a94d0b4169ef6f5881f0de97a8f07544a3b2027443d43dd88bf',
  '4d964c7e5f443f2f11cbb84fd4a104393ff43c2ccacda676f8d6f89b508fb61a',
  '5bfe1b7321846ec34423f3cac8d6004943d25579f7fc685c96b9a660ee58bb4e',
  'eb9b810af4fbd2c615fd8eacff3f5850e0a6d1fa951b8d3b9b53596a697e2a4f',
]);

function fingerprint(data) {
  const serialized = JSON.stringify(data, (_, item) =>
    item && typeof item === 'object' && !Array.isArray(item)
      ? Object.fromEntries(
          Object.keys(item)
            .sort()
            .map((k) => [k, item[k]]),
        )
      : item,
  );
  return createHash('sha256').update(serialized).digest('hex');
}

async function candidates(client) {
  const { rows } = await client.query(
    "SELECT key,value FROM settings WHERE key IN ('catalogSeeded','demoCatalogSeeded','printPricing')",
  );
  const settings = Object.fromEntries(rows.map(({ key, value }) => [key, value]));
  const plan = { products: [], categories: [], pricing: null };
  if (settings.catalogSeeded !== 'true' && settings.demoCatalogSeeded !== 'true') return plan;
  const untouched = await client.query(
    `
    SELECT * FROM products p WHERE payload->>'status' = 'active'
    AND NOT EXISTS (SELECT FROM audit a WHERE a.resource=p.id AND a.action LIKE 'product.%')
    AND NOT EXISTS (SELECT FROM variants v JOIN inventory_ledger i ON i.variant_id=v.id WHERE v.product_id=p.id AND i.reason <> 'demo_initial_stock')
    AND NOT EXISTS (SELECT FROM variants v JOIN reservations r ON r.variant_id=v.id WHERE v.product_id=p.id AND r.consumed=0 AND r.expires_at>$1)
  `,
    [Date.now()],
  );
  for (const { id, version, payload } of untouched.rows) {
    // Older versions persisted computed fields when refreshing the catalog.
    if (Array.isArray(payload.variants)) {
      for (const key of ['version', 'variants', 'available', 'includedPrint']) delete payload[key];
    }
    const variants = (
      await client.query('SELECT * FROM variants WHERE product_id=$1 ORDER BY position', [id])
    ).rows;
    if (!variants.every((v) => v.stock === (settings.demoCatalogSeeded === 'true' ? 10 : 0))) continue;
    const attributes = variants.map(({ id, version, position, stock, ...values }) => values);
    if (products.has(fingerprint([payload, attributes]))) plan.products.push({ id, version });
  }
  const unused = await client.query(
    `
    SELECT * FROM categories c WHERE published AND version=1
    AND NOT EXISTS (SELECT FROM products p WHERE p.payload->>'category'=c.id AND p.payload->>'status' <> 'archived' AND NOT (p.id=ANY($1::text[])))
  `,
    [plan.products.map((p) => p.id)],
  );
  for (const { guide, article_id, ...row } of unused.rows) {
    if (!guide && !article_id && categories.has(fingerprint(row)))
      plan.categories.push({ id: row.id, version: row.version });
  }
  if (
    settings.printPricing &&
    fingerprint(JSON.parse(settings.printPricing)) ===
      '381adef3e4062b9fcc6cd995e83221411bd3027daf28eb89fc70087b067a529f' &&
    !(await client.query("SELECT FROM audit WHERE action='settings.print-pricing' LIMIT 1")).rowCount
  )
    plan.pricing = settings.printPricing;
  return plan;
}

async function update(client, plan, restore) {
  for (const { id, version } of plan.products) {
    const result = await client.query(
      `UPDATE products SET payload=jsonb_set(payload,'{status}',to_jsonb($1::text)),version=version+1,updated_at=$2
      WHERE id=$3 AND version=$4`,
      [restore ? 'active' : 'archived', Date.now(), id, version + Number(restore)],
    );
    if (!result.rowCount) throw Error('Product was edited. No changes were made.');
  }
  for (const { id, version } of plan.categories) {
    const result = await client.query(
      'UPDATE categories SET published=$1,version=version+1 WHERE id=$2 AND version=$3',
      [restore, id, version + Number(restore)],
    );
    if (!result.rowCount) throw Error('Category was edited. No changes were made.');
  }
  if (plan.pricing) {
    const result = await client.query(
      restore
        ? "INSERT INTO settings (key,value) VALUES ('printPricing',$1)"
        : "DELETE FROM settings WHERE key='printPricing' AND value=$1",
      [plan.pricing],
    );
    if (!result.rowCount) throw Error('Pricing was edited. No changes were made.');
  }
  if (plan.products.length || plan.categories.length || plan.pricing) {
    await client.query(
      "INSERT INTO audit (id,actor,action,resource,details,created_at) VALUES ($1,'migration',$2,'catalog',$3,$4)",
      [randomUUID(), restore ? 'catalog.restore-samples' : 'catalog.archive-samples', plan, Date.now()],
    );
  }
}

const action = process.argv[2] || '--dry-run';
if (!['--dry-run', '--apply', '--restore'].includes(action) || process.argv.length > 3)
  throw Error('Expected --dry-run, --apply or --restore');
const { pool } = connect();
const client = await pool.connect();
try {
  await client.query(action === '--dry-run' ? 'BEGIN READ ONLY' : 'BEGIN');
  await client.query("SELECT pg_advisory_xact_lock(hashtext(current_schema()),hashtext('commerce'))");
  const restore = action === '--restore';
  let plan;
  if (restore) {
    const [last] = (
      await client.query(
        "SELECT action,details FROM audit WHERE actor='migration' AND action IN ('catalog.archive-samples','catalog.restore-samples') ORDER BY created_at DESC LIMIT 1",
      )
    ).rows;
    if (last?.action !== 'catalog.archive-samples') throw Error('No matching backup to restore.');
    plan = last.details;
  } else plan = await candidates(client);
  if (action !== '--dry-run') await update(client, plan, restore);
  await client.query('COMMIT');
  console.log({
    action,
    products: plan.products.map((p) => p.id),
    categories: plan.categories.map((c) => c.id),
    pricing: !!plan.pricing,
  });
} catch (error) {
  await client.query('ROLLBACK');
  throw error;
} finally {
  client.release();
  await pool.end();
}
