// src/db/database.ts
import { AppError } from "@/core/errors";
import * as SQLite from "expo-sqlite";
import { LATEST_VERSION, MIGRATIONS } from "./migrations";

export const DATABASE_NAME = "rezo-collect.db";

/** PRAGMA propres à CHAQUE connexion (à poser hors transaction). */
async function configureConnection(db: SQLite.SQLiteDatabase) {
  await db.execAsync("PRAGMA journal_mode = WAL;"); // 2 connexions peuvent coexister
  await db.execAsync("PRAGMA foreign_keys = ON;"); // sinon ON DELETE CASCADE est ignoré
  await db.execAsync("PRAGMA busy_timeout = 5000;"); // attend si l'autre connexion écrit
}

/**
 * Appelée UNE fois par <SQLiteProvider onInit>.
 * Configure la connexion puis applique les migrations manquantes.
 */
export async function initializeDatabase(db: SQLite.SQLiteDatabase) {
  try {
    await configureConnection(db);

    const row = await db.getFirstAsync<{ user_version: number }>(
      "PRAGMA user_version",
    );
    const currentVersion = row?.user_version ?? 0;
    if (currentVersion >= LATEST_VERSION) return;

    // Toutes les migrations manquantes dans UNE transaction (tout ou rien).
    await db.withTransactionAsync(async () => {
      for (const migration of MIGRATIONS) {
        if (migration.version <= currentVersion) continue;
        await db.execAsync(migration.up);
        await db.execAsync(`PRAGMA user_version = ${migration.version};`);
      }
    });
  } catch (cause) {
    console.error("[db init]", cause);
    throw new AppError(
      "DB_INIT_FAILED",
      "Impossible de préparer la base de données locale.",
      cause,
    );
  }
}

// ---------------------------------------------------------------------------
// Connexion "hors React" : la tâche GPS d'arrière-plan n'a pas accès au
// SQLiteProvider. Elle ouvre sa propre connexion vers LE MÊME fichier.
// ---------------------------------------------------------------------------
let backgroundDb: SQLite.SQLiteDatabase | null = null;

export async function getBackgroundDb(): Promise<SQLite.SQLiteDatabase> {
  if (!backgroundDb) {
    const db = await SQLite.openDatabaseAsync(DATABASE_NAME);
    await configureConnection(db);
    backgroundDb = db;
  }
  return backgroundDb;
}
