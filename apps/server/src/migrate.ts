import { config } from 'dotenv';
config({ path: '../../.env' });
import { migrateAlpha } from './db/alphaMigrations.js';
import { pool } from './db/index.js';
import { seedMapMedia } from './modules/map-studio/mediaSeed.js';

try {
  const history = await migrateAlpha(pool, './drizzle');
  await seedMapMedia();
  console.info('Database migration history verified (' + history.total + '), new migrations: ' + history.applied + '. Map Studio media catalog applied.');
}
finally { await pool.end(); }
