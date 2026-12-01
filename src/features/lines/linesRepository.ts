// src/features/lines/linesRepository.ts
// Tout le SQL des lignes et de leurs sens. Une ligne existe d'abord par
// elle-même (createLine) ; les autres écrans la CHOISISSENT, ils ne la créent pas.
import { AppError, guardDb } from "@/core/errors";
import type { Direction, LineRow } from "@/db/types";
import type { SQLiteDatabase } from "expo-sqlite";

export type LineDirectionSummary = {
  line_direction_id: number;
  line_id: number;
  line_code: string;
  direction: Direction;
  stops_count: number; // arrêts rattachés à ce (ligne, sens)
  ordered_count: number; // dont l'ordre est collecté
  points_count: number; // points du tracé officiel (0 = pas de tracé)
};

/** Vue d'ensemble d'une ligne pour l'accueil. */
export type LineOverview = {
  id: number;
  code: string;
  name: string | null;
  aller_points: number;
  retour_points: number;
  stops_count: number; // arrêts distincts de la ligne (tous sens confondus)
};

// --- Validation ---------------------------------------------------------------

/** "l 18" -> "L18". Refuse les codes vides ou bizarres. */
export function normalizeLineCode(raw: string): string {
  const code = raw.trim().toUpperCase().replace(/\s+/g, "");
  if (!/^[A-Z0-9_-]{1,12}$/.test(code)) {
    throw new AppError("VALIDATION_FAILED", "Code de ligne invalide. Exemple attendu : L18.");
  }
  return code;
}

const MAX_LINE_NAME = 60;

/** "  Ségbé   -  Campus " -> "Ségbé - Campus" */
export function normalizeLineName(raw: string): string {
  const name = raw.trim().replace(/\s+/g, " ");
  if (name.length < 3) {
    throw new AppError("VALIDATION_FAILED", "Donne un nom à la ligne (ex : Ségbé - Campus).");
  }
  if (name.length > MAX_LINE_NAME) {
    throw new AppError(
      "VALIDATION_FAILED",
      `Le nom de la ligne est trop long (${MAX_LINE_NAME} caractères max).`,
    );
  }
  return name;
}

// --- Lignes -------------------------------------------------------------------

/** Crée une ligne. Refuse un code déjà utilisé. */
export async function createLine(
  db: SQLiteDatabase,
  rawCode: string,
  rawName: string,
): Promise<LineRow> {
  const code = normalizeLineCode(rawCode);
  const name = normalizeLineName(rawName);
  return guardDb("Impossible de créer la ligne.", async () => {
    const existing = await db.getFirstAsync<{ id: number }>(
      "SELECT id FROM lines WHERE code = ?",
      code,
    );
    if (existing) throw new AppError("VALIDATION_FAILED", `La ligne ${code} existe déjà.`);

    const res = await db.runAsync(
      "INSERT INTO lines (code, name, created_at) VALUES (?, ?, ?)",
      code,
      name,
      Date.now(),
    );
    const line = await db.getFirstAsync<LineRow>(
      "SELECT * FROM lines WHERE id = ?",
      res.lastInsertRowId,
    );
    if (!line) throw new AppError("DB_QUERY_FAILED", "Ligne introuvable après création.");
    return line;
  });
}

/** Toutes les lignes, triées « naturellement » : L2 avant L12 avant L21. */
export async function listLines(db: SQLiteDatabase): Promise<LineRow[]> {
  return guardDb("Impossible de lire les lignes.", () =>
    db.getAllAsync<LineRow>("SELECT * FROM lines ORDER BY LENGTH(code), code"),
  );
}

/**
 * Supprime une ligne, ses sens, ses tracés et les rattachements d'arrêts.
 * Les ARRÊTS eux-mêmes sont conservés. Refusé pendant un enregistrement.
 */
export async function deleteLine(db: SQLiteDatabase, lineId: number): Promise<void> {
  await guardDb("Impossible de supprimer la ligne.", async () => {
    const recording = await db.getFirstAsync<{ id: number }>(
      `SELECT r.id FROM recordings r
         JOIN line_directions ld ON ld.id = r.line_direction_id
        WHERE ld.line_id = ? AND r.status = 'recording'`,
      lineId,
    );
    if (recording) {
      throw new AppError(
        "RECORDING_ACTIVE",
        "Un enregistrement est en cours sur cette ligne : termine-le ou abandonne-le d'abord.",
      );
    }
    await db.runAsync("DELETE FROM lines WHERE id = ?", lineId);
  });
}

// --- Sens ---------------------------------------------------------------------

/** Renvoie l'id du (ligne, sens), en le créant si besoin. La ligne DOIT exister. */
export async function getOrCreateLineDirectionId(
  db: SQLiteDatabase,
  lineId: number,
  direction: Direction,
): Promise<number> {
  return guardDb("Impossible d'enregistrer le sens de la ligne.", async () => {
    const line = await db.getFirstAsync<{ id: number }>(
      "SELECT id FROM lines WHERE id = ?",
      lineId,
    );
    if (!line) throw new AppError("VALIDATION_FAILED", "Cette ligne n'existe plus.");

    await db.runAsync(
      "INSERT OR IGNORE INTO line_directions (line_id, direction) VALUES (?, ?)",
      lineId,
      direction,
    );
    const ld = await db.getFirstAsync<{ id: number }>(
      "SELECT id FROM line_directions WHERE line_id = ? AND direction = ?",
      lineId,
      direction,
    );
    if (!ld) throw new AppError("DB_QUERY_FAILED", "Sens introuvable après création.");
    return ld.id;
  });
}

// --- Vues d'ensemble ---------------------------------------------------------------

export async function listLineDirectionSummaries(
  db: SQLiteDatabase,
): Promise<LineDirectionSummary[]> {
  return guardDb("Impossible de lire les lignes.", () =>
    db.getAllAsync<LineDirectionSummary>(
      `SELECT
         ld.id AS line_direction_id,
         l.id AS line_id,
         l.code AS line_code,
         ld.direction AS direction,
         (SELECT COUNT(*) FROM line_direction_stops s
            WHERE s.line_direction_id = ld.id) AS stops_count,
         (SELECT COUNT(*) FROM line_direction_stops s
            WHERE s.line_direction_id = ld.id AND s.ordre IS NOT NULL) AS ordered_count,
         (SELECT COUNT(*) FROM track_points p
            JOIN recordings r ON r.id = p.recording_id
            WHERE r.line_direction_id = ld.id AND r.is_current = 1) AS points_count
       FROM line_directions ld
       JOIN lines l ON l.id = ld.line_id
       ORDER BY LENGTH(l.code), l.code, ld.direction`,
    ),
  );
}

// Nombre de points du tracé officiel d'une ligne dans un sens donné.
const trackPointsFor = (direction: Direction) => `(
  SELECT COUNT(*) FROM track_points p
    JOIN recordings r ON r.id = p.recording_id
    JOIN line_directions ld ON ld.id = r.line_direction_id
   WHERE ld.line_id = l.id AND ld.direction = '${direction}' AND r.is_current = 1)`;

export async function listLinesOverview(db: SQLiteDatabase): Promise<LineOverview[]> {
  return guardDb("Impossible de lire les lignes.", () =>
    db.getAllAsync<LineOverview>(
      `SELECT l.id, l.code, l.name,
              ${trackPointsFor("aller")} AS aller_points,
              ${trackPointsFor("retour")} AS retour_points,
              (SELECT COUNT(DISTINCT lds.stop_id)
                 FROM line_direction_stops lds
                 JOIN line_directions ld ON ld.id = lds.line_direction_id
                WHERE ld.line_id = l.id) AS stops_count
         FROM lines l
        ORDER BY LENGTH(l.code), l.code`,
    ),
  );
}
