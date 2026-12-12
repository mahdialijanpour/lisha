// Local Windows development only. No cluster is created or reconfigured here.
import '../server/env.mjs';
import { existsSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import path from 'node:path';

if (process.platform === 'win32' && process.env.LISHA_LOCAL_POSTGRES === 'true' && process.env.DATABASE_URL) {
  const url = new URL(process.env.DATABASE_URL);
  const pgCtl = path.resolve(
    '.sites-local/tools/node_modules/@embedded-postgres/windows-x64/native/bin/pg_ctl.exe',
  );
  const data = path.resolve('.sites-local/pg17');
  if (
    url.hostname === '127.0.0.1' &&
    url.port === '55432' &&
    existsSync(pgCtl) &&
    existsSync(path.join(data, 'PG_VERSION'))
  ) {
    const options = { windowsHide: true, stdio: 'ignore' };
    const status = spawnSync(pgCtl, ['-D', data, 'status'], options);
    if (status.status === 3) {
      execFileSync(
        pgCtl,
        [
          '-D',
          data,
          '-l',
          path.resolve('.sites-local/pg17.log'),
          '-o',
          '-h 127.0.0.1 -p 55432',
          '-w',
          'start',
        ],
        options,
      );
    }
  }
}
