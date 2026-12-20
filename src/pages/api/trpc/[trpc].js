import { createNextApiHandler } from '@trpc/server/adapters/next';
import { appRouter } from '../../../../server/router.mjs';
import { getApi } from '../../../../server/api.mjs';

export const config = { api: { bodyParser: false, responseLimit: false } };
const handler = createNextApiHandler({
  router: appRouter,
  maxBodySize: 16 * 1024 * 1024,
  allowBatching: false,
  createContext: async (options) => (await getApi()).context(options),
  onError({ error, path }) {
    if (error.code === 'INTERNAL_SERVER_ERROR')
      console.error('tRPC', path, error.cause?.name, error.cause?.code);
  },
});

export default function trpcHandler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  return handler(req, res);
}
