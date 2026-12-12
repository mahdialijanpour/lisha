import '../server/env.mjs';
import { after } from 'node:test';
import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { connect, migrateDatabase } from '../server/db/connection.mjs';
import { CommerceStore } from '../server/commerce-store.mjs';
import { createPrintApi } from '../server/api.mjs';
import { prepareDemoCatalog, exportDemoCatalog } from '../server/demo-catalog.mjs';
import { insertCatalogFixture } from './fixtures/catalog.mjs';

const url = process.env.TEST_DATABASE_URL;
const schemas = new Map();
export async function testConnection(dir, { fixtures = false } = {}) {
  if (!url || url === process.env.DATABASE_URL)
    throw Error('Set TEST_DATABASE_URL to a separate PostgreSQL test database.');
  const namespace = schemas.get(dir) ?? 'test_' + randomUUID().replaceAll('-', '');
  const connection = connect(url, namespace);
  if (!schemas.has(dir)) {
    schemas.set(dir, namespace);
    await migrateDatabase(connection);
    if (fixtures) await insertCatalogFixture(connection);
  }
  return connection;
}
export async function openStore(dir, { fixtures = true } = {}) {
  return new CommerceStore(dir, await testConnection(dir, { fixtures })).initialize();
}
export async function openApi(options) {
  return createPrintApi({
    ...options,
    env: options.env || {},
    connection: await testConnection(options.dataDir, { fixtures: true }),
  });
}
export async function prepareDemo(options) {
  const connection = await testConnection(options.dataDir);
  try {
    return await prepareDemoCatalog({ ...options, connection });
  } finally {
    if (!connection.pool.ended) await connection.pool.end();
  }
}
export async function exportDemo(dir, target) {
  return exportDemoCatalog(dir, target, await testConnection(dir));
}
after(async () => {
  if (!schemas.size) return;
  const { db, pool } = connect(url, 'public');
  try {
    for (const schema of schemas.values())
      await db.execute(sql`DROP SCHEMA IF EXISTS ${sql.identifier(schema)} CASCADE`);
  } finally {
    await pool.end();
  }
});
