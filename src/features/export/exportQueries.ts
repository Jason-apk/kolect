// src/features/export/exportQueries.ts
// Lectures SQL destinées aux exports. Aucune mise en forme ici.
import { AppError, guardDb } from "@/core/errors";
import type { Direction, TrackPointRow } from "@/db/types";
import { loadCurrentTrack } from "@/features/recording/recordingRepository";
import { listStopsOfLineDirection, type LineDirectionStop } from "@/features/stops/stopsRepository";
import type { SQLiteDatabase } from "expo-sqlite";

/** Un arrêt rattaché à un (ligne, sens), avec son ordre (peut être null). */
export type MembershipRow = {
  line_code: string;
  direction: Direction;
  stop_code: string;
  name: string;
  lat: number;
  lon: number;
  accuracy_m: number | null;
  ordre: number | null;
};

/** Un arrêt du réseau (dédoublonné), avec la liste texte de ses lignes. */
export type NetworkStopRow = {
  stop_code: string;
  name: string;
  lat: number;
  lon: number;
  accuracy_m: number | null;
  lines: string | null;
};

export type LineDirectionExportData = {
  lineCode: string;
  direction: Direction;
  track: TrackPointRow[];
  stops: LineDirectionStop[];
};

export async function queryMemberships(
  db: SQLiteDatabase,
  lineCode?: string,
): Promise<MembershipRow[]> {
  const where = lineCode ? "WHERE l.code = ?" : "";
  const params = lineCode ? [lineCode] : [];
  return guardDb("Impossible de lire les arrêts à exporter.", () =>
    db.getAllAsync<MembershipRow>(
      `SELECT l.code AS line_code, ld.direction AS direction,
              s.stop_code, s.name, s.lat, s.lon, s.accuracy_m, lds.ordre
         FROM line_direction_stops lds
         JOIN line_directions ld ON ld.id = lds.line_direction_id
         JOIN lines l ON l.id = ld.line_id
         JOIN stops s ON s.id = lds.stop_id
         ${where}
        ORDER BY l.code, ld.direction, lds.ordre IS NULL, lds.ordre, s.name`,
      ...params,
    ),
  );
}

export async function queryNetworkStops(db: SQLiteDatabase): Promise<NetworkStopRow[]> {
  return guardDb("Impossible de lire les arrêts à exporter.", () =>
    db.getAllAsync<NetworkStopRow>(
      `SELECT s.stop_code, s.name, s.lat, s.lon, s.accuracy_m,
              (SELECT GROUP_CONCAT(l.code || ' ' || ld.direction, '; ')
                 FROM line_direction_stops lds
                 JOIN line_directions ld ON ld.id = lds.line_direction_id
                 JOIN lines l ON l.id = ld.line_id
                WHERE lds.stop_id = s.id) AS lines
         FROM stops s
        ORDER BY s.stop_code`,
    ),
  );
}

export async function queryLineDirectionData(
  db: SQLiteDatabase,
  lineDirectionId: number,
): Promise<LineDirectionExportData> {
  const info = await guardDb("Impossible de lire la ligne.", () =>
    db.getFirstAsync<{ line_code: string; direction: Direction }>(
      `SELECT l.code AS line_code, ld.direction AS direction
         FROM line_directions ld JOIN lines l ON l.id = ld.line_id
        WHERE ld.id = ?`,
      lineDirectionId,
    ),
  );
  if (!info) throw new AppError("NO_DATA", "Cette ligne n'existe plus.");

  const [track, stops] = await Promise.all([
    loadCurrentTrack(db, lineDirectionId),
    listStopsOfLineDirection(db, lineDirectionId),
  ]);
  return { lineCode: info.line_code, direction: info.direction, track, stops };
}
