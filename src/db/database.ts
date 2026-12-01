// src/db/database.ts
import * as SQLite from "expo-sqlite";
import { AppError } from "@/core/errors";
import { LATEST_VERSION, MIGRATIONS } from "./migrations";

export const DATABASE_NAME = "rezo-collect.db";

/**
 * Appelée UNE fois par <SQLiteProvider onInit={...}> avant d'afficher l'app.
 * Rôle : configurer la connexion puis appliquer les migrations manquantes.
 */
export async function initializeDatabase(db: SQLite.SQLiteDatabase) {
  try {
    // Ces PRAGMA sont propres à CHAQUE connexion et doivent être posés
    // HORS transaction.
    await db.execAsync("PRAGMA journal_mode = WAL;");
    await db.execAsync("PRAGMA foreign_keys = ON;"); // sans ça, les ON DELETE CASCADE sont ignorés !

    const row = await db.getFirstAsync<{ user_version: number }>(
      "PRAGMA user_version",
    );
    const currentVersion = row?.user_version ?? 0;
    if (currentVersion >= LATEST_VERSION) return;

    // Toutes les migrations manquantes dans UNE transaction :
    // si l'une échoue, la base reste dans son état précédent (tout ou rien).
    await db.withTransactionAsync(async () => {
      for (const migration of MIGRATIONS) {
        if (migration.version <= currentVersion) continue;
        await db.execAsync(migration.up);
        await db.execAsync(`PRAGMA user_version = ${migration.version};`);
      }
    });
  } catch (cause) {
    throw new AppError(
      "DB_INIT_FAILED",
      "Impossible de préparer la base de données locale.",
      cause,
    );
  }
}

// ---------------------------------------------------------------------------
// Connexion "hors React" : la tâche GPS d'arrière-plan (expo-task-manager)
// n'a pas accès au contexte du SQLiteProvider. Elle ouvre sa propre connexion
// vers LE MÊME fichier. Le mode WAL permet à deux connexions de coexister.
// ---------------------------------------------------------------------------
let backgroundDb: SQLite.SQLiteDatabase | null = null;

export async function getBackgroundDb(): Promise<SQLite.SQLiteDatabase> {
  if (!backgroundDb) {
    backgroundDb = await SQLite.openDatabaseAsync(DATABASE_NAME);
    await backgroundDb.execAsync("PRAGMA foreign_keys = ON;");
  }
  return backgroundDb;
}
