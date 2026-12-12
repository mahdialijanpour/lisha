import pg from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { sql } from 'drizzle-orm';
import * as schema from './schema.js';
import path from 'node:path';

export function connect(
  connectionString = process.env.DATABASE_URL,
  namespace = process.env.LISHA_DB_SCHEMA || 'public',
) {
  if (!connectionString) throw Error('DATABASE_URL is required. Configure PostgreSQL in .env.');
  if (!/^[a-z][a-z0-9_]{0,47}$/.test(namespace)) throw Error('Invalid PostgreSQL schema');
  const pool = new pg.Pool({
    connectionString,
    options: '-c search_path=' + namespace,
    max: 8,
    connectionTimeoutMillis: 8000,
  });
  pool.on('error', (error) => console.error('PostgreSQL connection error', error.code));
  return { pool, db: drizzle(pool, { schema }), namespace };
}
export async function migrateDatabase({ pool, namespace }) {
  const client = await pool.connect();
  try {
    await client.query('SELECT pg_advisory_lock(6215791)');
    const db = drizzle(client);
    if (namespace !== 'public')
      await db.execute(sql`CREATE SCHEMA IF NOT EXISTS ${sql.identifier(namespace)}`);
    await migrate(db, { migrationsFolder: path.resolve('drizzle'), migrationsSchema: namespace });
  } finally {
    try {
      await client.query('SELECT pg_advisory_unlock(6215791)');
    } finally {
      client.release();
    }
  }
}
