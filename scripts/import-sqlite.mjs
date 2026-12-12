// One-way offline migration. The old database is opened strictly read-only.
import '../server/env.mjs';
import { DatabaseSync } from 'node:sqlite';
import { sql } from 'drizzle-orm';
import path from 'node:path';
import { connect, migrateDatabase } from '../server/db/connection.mjs';
import * as tables from '../server/db/schema.js';
import { legacyCategories } from '../server/legacy-categories.mjs';
const source = path.resolve(process.argv[2] || process.env.LISHA_DATA_DIR || 'data', 'commerce.sqlite');
const sqlite = new DatabaseSync(source, { readOnly: true });
const target = connect();
const order = [
  'settings',
  'customers',
  'administrators',
  'sessions',
  'otp',
  'limits',
  'claims',
  'products',
  'variants',
  'orders',
  'payments',
  'reservations',
  'media',
  'audit',
  'inventory_ledger',
  'expenses',
  'customer_favorites',
  'product_reviews',
];
try {
  await migrateDatabase(target);
  sqlite.exec('BEGIN');
  const names = new Set(
    sqlite
      .prepare("SELECT name FROM sqlite_master WHERE type='table'")
      .all()
      .map((row) => row.name),
  );
  if (!names.has('products') || !names.has('settings')) throw Error('Not a Lisha database');
  await target.db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(6215792)`);
    for (const table of [tables.categories, tables.articles]) {
      if ((await tx.select().from(table).limit(1)).length)
        throw Error('Import requires an empty database. Existing data was preserved.');
    }
    for (const name of order) {
      const table = tables[name];
      if ((await tx.select().from(table).limit(1)).length)
        throw Error('Import requires an empty database. Existing data was preserved.');
      if (!names.has(name)) continue;
      const rows = sqlite.prepare('SELECT * FROM ' + name + ' ORDER BY rowid').all();
      for (const row of rows) {
        if (row.payload) row.payload = JSON.parse(row.payload);
        if (row.details) row.details = JSON.parse(row.details);
      }
      if (name === 'products' && rows.length) {
        const categories = legacyCategories(rows.map((row) => row.payload));
        if (categories.length) await tx.insert(tables.categories).values(categories);
      }
      for (let i = 0; i < rows.length; i += 250) await tx.insert(table).values(rows.slice(i, i + 250));
      const [{ count }] = await tx.select({ count: sql`count(*)::int` }).from(table);
      if (count !== rows.length) throw Error('Incomplete import: ' + name);
      console.log(name, count);
    }
  });
  console.log('Import committed to', new URL(process.env.DATABASE_URL).pathname);
} finally {
  sqlite.close();
  await target.pool.end();
}
