import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { and, eq, isNull } from 'drizzle-orm';
import { media, print_assets, print_requests } from './schema.js';

const readIfPresent = (file) => readFile(file).catch(error => {
  if (error.code !== 'ENOENT') throw error;
});

async function* records(dir, pattern, table, db) {
  const files = await readdir(dir).catch(error => {
    if (error.code !== 'ENOENT') throw error;
    return [];
  });
  const candidates = files.filter(file => pattern.test(file));
  if (!candidates.length) return;
  const existing = new Set((await db.select({ id: table.id }).from(table)).map(row => row.id));
  for (const file of candidates) {
    const id = file.slice(0, -5);
    if (existing.has(id)) continue;
    const bytes = await readIfPresent(path.join(dir, file));
    if (!bytes) continue;
    const record = JSON.parse(bytes.toString('utf8'));
    if (record.id !== id || !/^[a-f0-9]{64}$/.test(record.owner))
      throw Error('A legacy print record has invalid metadata.');
    yield record;
  }
}

export async function importLocalFiles(db, dataDir) {
  const catalog = await db.select({ id: media.id, file: media.file }).from(media).where(isNull(media.bytes));
  for (const { id, file } of catalog) {
    if (file !== path.basename(file)) throw Error('Invalid legacy catalog image filename.');
    const bytes = await readIfPresent(path.join(dataDir, 'catalog', file));
    if (bytes) await db.update(media).set({ bytes }).where(and(eq(media.id, id), isNull(media.bytes)));
  }

  const assets = path.join(dataDir, 'assets');
  for await (const record of records(assets, /^[a-f0-9]{32}\.json$/, print_assets, db)) {
    const { id, owner, originalFile, previewFile } = record;
    if (![originalFile, previewFile].every(file => typeof file === 'string' && file === path.basename(file)))
      throw Error('Invalid legacy print image filename.');
    const [original, preview] = await Promise.all([
      readIfPresent(path.join(assets, originalFile)),
      readIfPresent(path.join(assets, previewFile)),
    ]);
    if (original && preview)
      await db.insert(print_assets).values({ id, owner, record, original, preview }).onConflictDoNothing();
  }

  const requests = path.join(dataDir, 'orders');
  for await (const receipt of records(requests, /^LS-[A-F0-9]{16}\.json$/, print_requests, db)) {
    const { id, owner } = receipt;
    await db.insert(print_requests).values({ id, owner, receipt }).onConflictDoNothing();
  }
}
