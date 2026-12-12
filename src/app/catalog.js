import { cache } from 'react';
import { getApi } from '../../server/api.mjs';
import { buyerReviews } from '../../server/customer-features.mjs';

// Share the layout's published inventory snapshot with metadata and JSON-LD.
export const getCatalog = cache(async () => (await getApi()).publicCatalog());
export const getBuyerReviews = cache(async () => buyerReviews((await getApi()).store, null));
