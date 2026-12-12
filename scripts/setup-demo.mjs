import '../server/env.mjs';
import path from 'node:path';
import { connect, migrateDatabase } from '../server/db/connection.mjs';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import { exportDemoCatalog, prepareDemoCatalog } from '../server/demo-catalog.mjs';

const dataDir = path.resolve(process.env.LISHA_DATA_DIR || 'data');
let temporary;
const target = connect();
try {
  await migrateDatabase(target);
  // Only this explicit command imports a catalog. Demo sign-in does not depend on it.
  if (process.env.LISHA_DEMO_SOURCE_DIR || process.env.LISHA_DEMO_SOURCE_DATABASE_URL) {
    const sourceUrl = process.env.LISHA_DEMO_SOURCE_DATABASE_URL;
    if (!process.env.LISHA_DEMO_SOURCE_DIR || !sourceUrl || sourceUrl === process.env.DATABASE_URL)
      throw Error('Set LISHA_DEMO_SOURCE_DIR and a separate LISHA_DEMO_SOURCE_DATABASE_URL.');
    const sourceDir = path.resolve(process.env.LISHA_DEMO_SOURCE_DIR);
    if (sourceDir === dataDir) throw Error('Source and target data directories must differ.');
    temporary = await mkdtemp(path.join(os.tmpdir(), 'lisha-demo-export-'));
    await exportDemoCatalog(sourceDir, temporary, connect(sourceUrl));
  }
  const result = await prepareDemoCatalog({
    dataDir,
    connection: target,
    ...(temporary ? { catalogDir: temporary } : {}),
  });
  console.log(
    result.skipped
      ? 'Demo catalog already prepared; existing changes were preserved.'
      : `Demo prepared: ${result.products} products in ${dataDir}.`,
  );
} finally {
  if (!target.pool.ended) await target.pool.end();
  if (temporary) await rm(temporary, { recursive: true, force: true });
}
