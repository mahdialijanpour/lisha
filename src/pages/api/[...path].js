import { getApi } from '../../../server/api.mjs';
export const config = { api: { bodyParser: false, responseLimit: false } };
export default async function handler(req, res) {
  const api = await getApi();
  await api(req, res);
}
