import { PORT } from './config.js';
import { isPostgresMode } from './db.js';
import { createApp, ensureDatabaseReady } from './app.js';

await ensureDatabaseReady();
const app = createApp();

app.listen(PORT, '0.0.0.0', () => {
  console.log(
    `PETAiKARAN GAMING server running on port ${PORT} (${isPostgresMode() ? 'PostgreSQL' : 'SQLite'})`
  );
});

export default app;
