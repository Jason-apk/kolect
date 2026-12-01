// src/features/recording/recordingRepository.ts
// Tout le SQL des enregistrements de tracé et de leurs points GPS.
// Utilisé par l'UI ET par la tâche GPS d'arrière-plan (d'où le paramètre `db`).
import { AppError, guardDb } from "@/core/errors";
import type { Direction, TrackPointRow } from "@/db/types";
import type { SQLiteDatabase } from "expo-sqlite";

export type ActiveRecording = {
  id: number;
  line_direction_id: number;
  with_stops: number; // 1 = avec arrêts
  started_at: number;
  line_id: number;
  line_code: string;
  line_name: string | null;
  direction: Direction;
};

export type RecordingStats = {
  pointsCount: number;
  lastAccuracyM: number | null;
};

export type NewTrackPoint = {
  lat: number;
  lon: number;
  accuracyM: number | null;
  speedMs: number | null;
  recordedAt: number;
};

export async function getActiveRecording(db: SQLiteDatabase): Promise<ActiveRecording | null> {
  return guardDb("Impossible de lire l'enregistrement en cours.", async () => {
    const row = await db.getFirstAsync<ActiveRecording>(
      `SELECT r.id, r.line_direction_id, r.with_stops, r.started_at,
              l.id AS line_id, l.code AS line_code, l.name AS line_name,
              ld.direction AS direction
         FROM recordings r
         JOIN line_directions ld ON ld.id = r.line_direction_id
         JOIN lines l ON l.id = ld.line_id
        WHERE r.status = 'recording'
        ORDER BY r.id DESC LIMIT 1`,
    );
    return row ?? null;
  });
}

export async function startRecording(
  db: SQLiteDatabase,
  lineDirectionId: number,
  withStops: boolean,
): Promise<number> {
  return guardDb("Impossible de démarrer l'enregistrement.", async () => {
    const active = await getActiveRecording(db);
    if (active) {
      throw new AppError(
        "RECORDING_ACTIVE",
        `Un enregistrement est déjà en cours (${active.line_code} ${active.direction}).`,
      );
    }
    const res = await db.runAsync(
      "INSERT INTO recordings (line_direction_id, status, with_stops, started_at) VALUES (?, 'recording', ?, ?)",
      lineDirectionId,
      withStops ? 1 : 0,
      Date.now(),
    );
    return res.lastInsertRowId;
  });
}

/** Insère un lot de points dans UNE transaction (économise la batterie). */
export async function appendTrackPoints(
  db: SQLiteDatabase,
  recordingId: number,
  points: NewTrackPoint[],
): Promise<void> {
  if (points.length === 0) return;
  await guardDb("Impossible d'enregistrer les points GPS.", async () => {
    const stmt = await db.prepareAsync(
      `INSERT INTO track_points (recording_id, lat, lon, accuracy_m, speed_ms, recorded_at)
       VALUES ($recordingId, $lat, $lon, $accuracyM, $speedMs, $recordedAt)`,
    );
    try {
      await db.withTransactionAsync(async () => {
        for (const p of points) {
          await stmt.executeAsync({
            $recordingId: recordingId,
            $lat: p.lat,
            $lon: p.lon,
            $accuracyM: p.accuracyM,
            $speedMs: p.speedMs,
            $recordedAt: p.recordedAt,
          });
        }
      });
    } finally {
      await stmt.finalizeAsync();
    }
  });
}

export async function getRecordingStats(
  db: SQLiteDatabase,
  recordingId: number,
): Promise<RecordingStats> {
  return guardDb("Impossible de lire les statistiques du tracé.", async () => {
    const count = await db.getFirstAsync<{ n: number }>(
      "SELECT COUNT(*) AS n FROM track_points WHERE recording_id = ?",
      recordingId,
    );
    const last = await db.getFirstAsync<{ accuracy_m: number | null }>(
      "SELECT accuracy_m FROM track_points WHERE recording_id = ? ORDER BY id DESC LIMIT 1",
      recordingId,
    );
    return { pointsCount: count?.n ?? 0, lastAccuracyM: last?.accuracy_m ?? null };
  });
}

export async function completeRecording(db: SQLiteDatabase, recordingId: number): Promise<void> {
  await guardDb("Impossible de terminer l'enregistrement.", () =>
    db.runAsync(
      "UPDATE recordings SET status = 'completed', ended_at = ? WHERE id = ?",
      Date.now(),
      recordingId,
    ),
  );
}

/** Abandon : supprime l'enregistrement et ses points (ON DELETE CASCADE). */
export async function discardRecording(db: SQLiteDatabase, recordingId: number): Promise<void> {
  await guardDb("Impossible d'abandonner l'enregistrement.", () =>
    db.runAsync("DELETE FROM recordings WHERE id = ?", recordingId),
  );
}

/** Le tracé officiel actuel d'un (ligne, sens), s'il existe. */
export async function getCurrentRecordingSummary(
  db: SQLiteDatabase,
  lineDirectionId: number,
): Promise<{ id: number; pointsCount: number } | null> {
  return guardDb("Impossible de lire le tracé existant.", async () => {
    const rec = await db.getFirstAsync<{ id: number }>(
      "SELECT id FROM recordings WHERE line_direction_id = ? AND is_current = 1",
      lineDirectionId,
    );
    if (!rec) return null;
    const count = await db.getFirstAsync<{ n: number }>(
      "SELECT COUNT(*) AS n FROM track_points WHERE recording_id = ?",
      rec.id,
    );
    return { id: rec.id, pointsCount: count?.n ?? 0 };
  });
}

/** Rend ce tracé "officiel" et supprime l'ancien (APRÈS confirmation). */
export async function promoteRecording(db: SQLiteDatabase, recordingId: number): Promise<void> {
  await guardDb("Impossible de valider le tracé.", async () => {
    await db.withTransactionAsync(async () => {
      const rec = await db.getFirstAsync<{ line_direction_id: number }>(
        "SELECT line_direction_id FROM recordings WHERE id = ?",
        recordingId,
      );
      if (!rec) throw new AppError("NO_DATA", "Enregistrement introuvable.");
      await db.runAsync(
        "DELETE FROM recordings WHERE line_direction_id = ? AND is_current = 1 AND id != ?",
        rec.line_direction_id,
        recordingId,
      );
      await db.runAsync("UPDATE recordings SET is_current = 1 WHERE id = ?", recordingId);
    });
  });
}

/** Points du tracé officiel d'un (ligne, sens), dans l'ordre d'enregistrement. */
export async function loadCurrentTrack(
  db: SQLiteDatabase,
  lineDirectionId: number,
): Promise<TrackPointRow[]> {
  return guardDb("Impossible de lire le tracé.", () =>
    db.getAllAsync<TrackPointRow>(
      `SELECT p.lat, p.lon, p.accuracy_m, p.speed_ms, p.recorded_at
         FROM track_points p
         JOIN recordings r ON r.id = p.recording_id
        WHERE r.line_direction_id = ? AND r.is_current = 1
        ORDER BY p.id`,
      lineDirectionId,
    ),
  );
}
