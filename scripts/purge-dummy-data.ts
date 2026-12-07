import 'dotenv/config';
import { closeDb } from '../src/server/db/connection.ts';
import {
  closePostgresBridge,
  getPostgresStatus,
  initializePostgresBridge,
  syncChangesToPostgres,
} from '../src/server/db/postgresBridge.ts';
import { initializeSchema } from '../src/server/db/schema.ts';
import { purgeDummyData, seedEnterpriseDatabase } from '../src/server/db/seed.ts';

async function main() {
  // Ensure demo seeding is disabled during cleanup
  delete process.env.VELORA_SEED_DEMO_DATA;

  initializeSchema();
  const pgBefore = await initializePostgresBridge();
  if (pgBefore.enabled && !pgBefore.connected) {
    throw new Error(`PostgreSQL connection failed: ${pgBefore.lastError || 'unknown error'}`);
  }

  const deleted = purgeDummyData();
  seedEnterpriseDatabase();

  await syncChangesToPostgres();
  const pgAfter = getPostgresStatus();
  await closePostgresBridge();
  closeDb();

  const totalRows = Object.values(deleted).reduce((acc, n) => acc + n, 0);
  console.log(`Velora Clean-Slate Purge Complete: removed ${totalRows} dummy row(s) across ${Object.keys(deleted).length} table(s).`);
  if (Object.keys(deleted).length > 0) {
    console.table(deleted);
  }
  if (pgAfter.enabled) {
    console.log(`PostgreSQL (${pgAfter.database} / ${pgAfter.schema}) synced at ${pgAfter.lastSyncedAt}.`);
  } else {
    console.log('SQLite database cleaned (PostgreSQL not configured in .env).');
  }
}

main().catch((err) => {
  console.error('Failed to purge dummy data:', err);
  process.exit(1);
});
