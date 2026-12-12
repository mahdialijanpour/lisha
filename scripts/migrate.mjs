import '../server/env.mjs';
import path from 'node:path';
import { connect, migrateDatabase } from '../server/db/connection.mjs';
import { CommerceStore } from '../server/commerce-store.mjs';
import { importLocalFiles } from '../server/db/import-local-files.mjs';

const dataDir = path.resolve(process.env.LISHA_DATA_DIR || 'data');
const connection = connect();
try {
  await migrateDatabase(connection);
  await new CommerceStore(dataDir, connection).initialize();
  await importLocalFiles(connection.db, dataDir);
  console.log('PostgreSQL schema ready.');
} finally {
  await connection.pool.end();
}
