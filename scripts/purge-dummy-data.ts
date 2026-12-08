import 'dotenv/config';
import { closeDb } from '../src/server/db/connection.ts';
import { initializeSchema } from '../src/server/db/schema.ts';
import { purgeDummyData, seedEnterpriseDatabase } from '../src/server/db/seed.ts';

async function main() {
  delete process.env.VELORA_SEED_DEMO_DATA;

  await initializeSchema();
  const deleted = purgeDummyData() || {};
  seedEnterpriseDatabase();

  closeDb();

  const deletedRecord = deleted as Record<string, number>;
  const totalRows = Object.values(deletedRecord).reduce((acc: number, n: number) => acc + n, 0);
  console.log(`Velora Clean-Slate Purge Complete: removed ${totalRows} dummy row(s) across ${Object.keys(deletedRecord).length} table(s).`);
  if (Object.keys(deletedRecord).length > 0) {
    console.table(deletedRecord);
  }
  console.log('PostgreSQL database cleaned.');
}

main().catch((err) => {
  console.error('Failed to purge dummy data:', err);
  process.exit(1);
});
