import { createTRPCClient, httpLink } from '@trpc/client';
import type { appRouter } from '../server/router.mjs';

export const trpc = createTRPCClient<typeof appRouter>({
  links: [httpLink({ url: '/api/trpc' })],
});
