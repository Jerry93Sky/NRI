import { config } from 'dotenv';
config({ path: '../../.env' });
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { db, pool } from './db/index.js';
import { seedMapMedia } from './modules/map-studio/mediaSeed.js';

try {
  await migrate(db, { migrationsFolder: './drizzle' });
  await seedMapMedia();
  console.info('Database migrations and Map Studio media catalog applied.');
}
finally { await pool.end(); }
