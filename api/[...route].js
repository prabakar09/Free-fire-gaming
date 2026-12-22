import { createApp } from '../server/app.js';

const app = createApp();

export default async function handler(req, res) {
  if (req.url && !req.url.startsWith('/api')) {
    req.url = req.url.startsWith('/') ? `/api${req.url}` : `/api/${req.url}`;
  }
  return app(req, res);
}
