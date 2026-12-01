// src/features/stops/stopsRepository.ts
// Tout le SQL des arrêts et de leur appartenance aux (ligne, sens).
import { toNameKey } from "@/core/format";
import { AppError, guardDb } from "@/core/errors";
import { haversineM, type LatLon } from "@/core/geo";
import type { Direction, StopRow } from "@/db/types";
import { getOrCreateLineDirectionId } from "@/features/lines/linesRepository";
import type { SQLiteDatabase } from "expo-sqlite";

export type ServedLine = { lineId: number; direction: Direction };

export type NewStopInput = {
  name: string;
  lat: number;
  lon: number;
  accuracyM: number;
  samplesCount: number;
  served: ServedLine[]; // (ligne, sens) desservis — SANS ordre
};

export type StopWithDistance = StopRow & { distanceM: number };
export type StopWithLines = StopRow & { lines: string | null }; // ex : "L12 aller; L21 aller"
export type LineDirectionStop = StopRow & {
  ordre: number | null;
  passed_at: number | null;
};

function validateName(raw: string): string {
  const name = raw.trim().replace(/\s+/g, " ");
  if (name.length === 0) {
    throw new AppError("VALIDATION_FAILED", "Donne un nom à l'arrêt.");
  }
  if (name.length > 100) {
    throw new AppError("VALIDATION_FAILED", "Le nom de l'arrêt est trop long (100 caractères max).");
  }
  return name;
}

// --- Lecture ---------------------------------------------------------------

export async function getStopById(db: SQLiteDatabase, id: number): Promise<StopRow> {
  const stop = await guardDb("Impossible de lire l'arrêt.", () =>
    db.getFirstAsync<StopRow>("SELECT * FROM stops WHERE id = ?", id),
  );
  if (!stop) throw new AppError("STOP_NOT_FOUND", "Cet arrêt n'existe plus.");
  return stop;
}

export async function listStops(db: SQLiteDatabase): Promise<StopRow[]> {
  return guardDb("Impossible de lire les arrêts.", () =>
    db.getAllAsync<StopRow>("SELECT * FROM stops ORDER BY stop_code"),
  );
}

/** Tous les arrêts avec la liste texte de leurs lignes (pour l'accueil). */
export async function listStopsWithLines(db: SQLiteDatabase): Promise<StopWithLines[]> {
  return guardDb("Impossible de lire les arrêts.", () =>
    db.getAllAsync<StopWithLines>(
      `SELECT s.*,
              (SELECT GROUP_CONCAT(l.code || ' ' || ld.direction, '; ')
                 FROM line_direction_stops lds
                 JOIN line_directions ld ON ld.id = lds.line_direction_id
                 JOIN lines l ON l.id = ld.line_id
                WHERE lds.stop_id = s.id) AS lines
         FROM stops s
        ORDER BY s.created_at DESC`,
    ),
  );
}

export async function findStopsByName(db: SQLiteDatabase, name: string): Promise<StopRow[]> {
  return guardDb("Impossible de chercher l'arrêt.", () =>
    db.getAllAsync<StopRow>("SELECT * FROM stops WHERE name_key = ?", toNameKey(name)),
  );
}

/** Arrêts dans un rayon donné, du plus proche au plus loin. */
export async function findNearbyStops(
  db: SQLiteDatabase,
  position: LatLon,
  radiusM: number,
): Promise<StopWithDistance[]> {
  const all = await listStops(db);
  return all
    .map((s) => ({ ...s, distanceM: haversineM(position, s) }))
    .filter((s) => s.distanceM <= radiusM)
    .sort((a, b) => a.distanceM - b.distanceM);
}

export async function listStopsOfLineDirection(
  db: SQLiteDatabase,
  lineDirectionId: number,
): Promise<LineDirectionStop[]> {
  return guardDb("Impossible de lire les arrêts de la ligne.", () =>
    db.getAllAsync<LineDirectionStop>(
      `SELECT s.*, lds.ordre, lds.passed_at
         FROM line_direction_stops lds
         JOIN stops s ON s.id = lds.stop_id
        WHERE lds.line_direction_id = ?
        ORDER BY lds.ordre IS NULL, lds.ordre, s.name`,
      lineDirectionId,
    ),
  );
}

export async function countOrderedStops(
  db: SQLiteDatabase,
  lineDirectionId: number,
): Promise<number> {
  const row = await guardDb("Impossible de compter les arrêts.", () =>
    db.getFirstAsync<{ n: number }>(
      "SELECT COUNT(*) AS n FROM line_direction_stops WHERE line_direction_id = ? AND ordre IS NOT NULL",
      lineDirectionId,
    ),
  );
  return row?.n ?? 0;
}

// --- Écriture : création / écrasement --------------------------------------

/** Rattache l'arrêt aux (ligne, sens) donnés. Renvoie les ids de line_directions. */
async function attachServedLines(
  db: SQLiteDatabase,
  stopId: number,
  served: ServedLine[],
): Promise<number[]> {
  const ids: number[] = [];
  for (const s of served) {
    const ldId = await getOrCreateLineDirectionId(db, s.lineId, s.direction);
    await db.runAsync(
      "INSERT OR IGNORE INTO line_direction_stops (line_direction_id, stop_id) VALUES (?, ?)",
      ldId,
      stopId,
    );
    ids.push(ldId);
  }
  return ids;
}

export async function createStop(db: SQLiteDatabase, input: NewStopInput): Promise<StopRow> {
  const name = validateName(input.name);
  const stopId = await guardDb("Impossible d'enregistrer l'arrêt.", async () => {
    let newId = 0;
    await db.withTransactionAsync(async () => {
      const next = await db.getFirstAsync<{ n: number }>(
        "SELECT COALESCE(MAX(CAST(SUBSTR(stop_code, 2) AS INTEGER)), 0) + 1 AS n FROM stops WHERE stop_code LIKE 'C%'",
      );
      const stopCode = `C${String(next?.n ?? 1).padStart(4, "0")}`;
      const now = Date.now();
      const res = await db.runAsync(
        `INSERT INTO stops
           (stop_code, name, name_key, lat, lon, accuracy_m, samples_count, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        stopCode,
        name,
        toNameKey(name),
        input.lat,
        input.lon,
        input.accuracyM,
        input.samplesCount,
        now,
        now,
      );
      newId = res.lastInsertRowId;
      await attachServedLines(db, newId, input.served);
    });
    return newId;
  });
  return getStopById(db, stopId);
}

/**
 * Écrase un arrêt existant (à appeler APRÈS confirmation de l'utilisateur).
 * Règle : position et nom remplacés ; les (ligne, sens) conservés gardent
 * leur ordre ; ceux retirés sont détachés ; les nouveaux sont ajoutés sans ordre.
 */
export async function overwriteStop(
  db: SQLiteDatabase,
  stopId: number,
  input: NewStopInput,
): Promise<StopRow> {
  const name = validateName(input.name);
  await guardDb("Impossible d'écraser l'arrêt.", async () => {
    await db.withTransactionAsync(async () => {
      const res = await db.runAsync(
        `UPDATE stops
            SET name = ?, name_key = ?, lat = ?, lon = ?,
                accuracy_m = ?, samples_count = ?, updated_at = ?
          WHERE id = ?`,
        name,
        toNameKey(name),
        input.lat,
        input.lon,
        input.accuracyM,
        input.samplesCount,
        Date.now(),
        stopId,
      );
      if (res.changes === 0) {
        throw new AppError("STOP_NOT_FOUND", "L'arrêt à écraser n'existe plus.");
      }
      const keepIds = await attachServedLines(db, stopId, input.served);
      if (keepIds.length === 0) {
        await db.runAsync("DELETE FROM line_direction_stops WHERE stop_id = ?", stopId);
      } else {
        const placeholders = keepIds.map(() => "?").join(", ");
        await db.runAsync(
          `DELETE FROM line_direction_stops
            WHERE stop_id = ? AND line_direction_id NOT IN (${placeholders})`,
          stopId,
          ...keepIds,
        );
      }
    });
  });
  return getStopById(db, stopId);
}

export async function deleteStop(db: SQLiteDatabase, stopId: number): Promise<void> {
  await guardDb("Impossible de supprimer l'arrêt.", () =>
    db.runAsync("DELETE FROM stops WHERE id = ?", stopId),
  );
}

// --- Ordre des arrêts (pendant un enregistrement "avec arrêts") ------------

/** Donne à l'arrêt le prochain numéro d'ordre. Renvoie ce numéro. */
export async function assignNextOrder(
  db: SQLiteDatabase,
  lineDirectionId: number,
  stopId: number,
  passedAt: number,
): Promise<number> {
  return guardDb("Impossible d'enregistrer l'ordre de l'arrêt.", async () => {
    let ordre = 0;
    await db.withTransactionAsync(async () => {
      await db.runAsync(
        "INSERT OR IGNORE INTO line_direction_stops (line_direction_id, stop_id) VALUES (?, ?)",
        lineDirectionId,
        stopId,
      );
      const current = await db.getFirstAsync<{ ordre: number | null }>(
        "SELECT ordre FROM line_direction_stops WHERE line_direction_id = ? AND stop_id = ?",
        lineDirectionId,
        stopId,
      );
      if (current?.ordre != null) {
        throw new AppError(
          "VALIDATION_FAILED",
          `Cet arrêt est déjà le n°${current.ordre} de cette ligne.`,
        );
      }
      const next = await db.getFirstAsync<{ n: number }>(
        "SELECT COALESCE(MAX(ordre), 0) + 1 AS n FROM line_direction_stops WHERE line_direction_id = ?",
        lineDirectionId,
      );
      ordre = next?.n ?? 1;
      await db.runAsync(
        "UPDATE line_direction_stops SET ordre = ?, passed_at = ? WHERE line_direction_id = ? AND stop_id = ?",
        ordre,
        passedAt,
        lineDirectionId,
        stopId,
      );
    });
    return ordre;
  });
}

/** Annule le dernier arrêt ordonné (erreur de tap). */
export async function undoLastOrder(db: SQLiteDatabase, lineDirectionId: number): Promise<void> {
  await guardDb("Impossible d'annuler le dernier arrêt.", () =>
    db.runAsync(
      `UPDATE line_direction_stops SET ordre = NULL, passed_at = NULL
        WHERE line_direction_id = ?
          AND ordre = (SELECT MAX(ordre) FROM line_direction_stops WHERE line_direction_id = ?)`,
      lineDirectionId,
      lineDirectionId,
    ),
  );
}

/** Efface tous les ordres d'un (ligne, sens) — les arrêts restent rattachés. */
export async function resetOrders(db: SQLiteDatabase, lineDirectionId: number): Promise<void> {
  await guardDb("Impossible de réinitialiser l'ordre.", () =>
    db.runAsync(
      "UPDATE line_direction_stops SET ordre = NULL, passed_at = NULL WHERE line_direction_id = ?",
      lineDirectionId,
    ),
  );
}
