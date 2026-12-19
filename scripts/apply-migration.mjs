import { readFile } from "node:fs/promises";
import process from "node:process";
import { Client } from "pg";

const migrationPath = process.argv[2];
const databaseUrl = process.env.DATABASE_URL;

if (!migrationPath || !databaseUrl) {
  console.error("Usage: DATABASE_URL=... node scripts/apply-migration.mjs path/to/migration.sql");
  process.exitCode = 1;
} else {
  await applyMigration(migrationPath, databaseUrl);
}

async function applyMigration(path, connectionString) {
  const migration = await readFile(path, "utf8");
  const client = new Client({ connectionString });

  try {
    await client.connect();
    await client.query("BEGIN");
    await client.query(migration);
    await client.query("COMMIT");
    console.log(`Applied database migration: ${path}`);
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // Preserve the original migration error.
    }
    console.error(
      `Database migration failed: ${error instanceof Error ? error.message : "unknown error"}`,
    );
    process.exitCode = 1;
  } finally {
    await client.end();
  }
}
