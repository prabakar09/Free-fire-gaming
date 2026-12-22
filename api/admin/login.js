import { createApp } from '../../server/app.js';

const app = createApp();

export default async function handler(req, res) {
  if (!req.url || !req.url.startsWith('/api/admin/login')) {
    const queryIdx = req.url ? req.url.indexOf('?') : -1;
    const qs = queryIdx >= 0 ? req.url.slice(queryIdx) : '';
    req.url = `/api/admin/login${qs}`;
  }
  return app(req, res);
}
