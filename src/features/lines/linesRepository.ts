// src/features/lines/linesRepository.ts
// Tout le SQL qui concerne les lignes, les sens et les compteurs globaux.
import { AppError, guardDb } from "@/core/errors";
import type { Direction, LineRow } from "@/db/types";
import type { SQLiteDatabase } from "expo-sqlite";

export type LineDirectionSummary = {
  line_direction_id: number;
  line_code: string;
  direction: Direction;
  stops_count: number; // arrêts rattachés à ce (ligne, sens)
  ordered_count: number; // dont l'ordre est collecté
  points_count: number; // points du tracé officiel (0 = pas de tracé)
};

export type AppCounts = { stops: number; directions: number; tracks: number };

/** "l 18" -> "L18". Refuse les codes vides ou bizarres. */
export function normalizeLineCode(raw: string): string {
  const code = raw.trim().toUpperCase().replace(/\s+/g, "");
  if (!/^[A-Z0-9_-]{1,12}$/.test(code)) {
    throw new AppError(
      "VALIDATION_FAILED",
      "Code de ligne invalide. Exemple attendu : L18.",
    );
  }
  return code;
}

/** Crée la ligne et le sens s'ils n'existent pas, renvoie l'id du (ligne, sens). */
export async function getOrCreateLineDirectionId(
  db: SQLiteDatabase,
  rawCode: string,
  direction: Direction,
): Promise<number> {
  const code = normalizeLineCode(rawCode);
  return guardDb("Impossible d'enregistrer la ligne.", async () => {
    await db.runAsync(
      "INSERT OR IGNORE INTO lines (code, created_at) VALUES (?, ?)",
      code,
      Date.now(),
    );
    const line = await db.getFirstAsync<{ id: number }>(
      "SELECT id FROM lines WHERE code = ?",
      code,
    );
    if (!line)
      throw new AppError(
        "DB_QUERY_FAILED",
        "Ligne introuvable après création.",
      );

    await db.runAsync(
      "INSERT OR IGNORE INTO line_directions (line_id, direction) VALUES (?, ?)",
      line.id,
      direction,
    );
    const ld = await db.getFirstAsync<{ id: number }>(
      "SELECT id FROM line_directions WHERE line_id = ? AND direction = ?",
      line.id,
      direction,
    );
    if (!ld)
      throw new AppError("DB_QUERY_FAILED", "Sens introuvable après création.");
    return ld.id;
  });
}

export async function listLineCodes(db: SQLiteDatabase): Promise<string[]> {
  return guardDb("Impossible de lire les lignes.", async () => {
    const rows = await db.getAllAsync<{ code: string }>(
      "SELECT code FROM lines ORDER BY code",
    );
    return rows.map((r) => r.code);
  });
}

export async function listLineDirectionSummaries(
  db: SQLiteDatabase,
): Promise<LineDirectionSummary[]> {
  return guardDb("Impossible de lire les lignes.", () =>
    db.getAllAsync<LineDirectionSummary>(
      `SELECT
         ld.id AS line_direction_id,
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
       ORDER BY l.code, ld.direction`,
    ),
  );
}

export async function getAppCounts(db: SQLiteDatabase): Promise<AppCounts> {
  return guardDb("Impossible de lire les statistiques.", async () => {
    const row = await db.getFirstAsync<AppCounts>(
      `SELECT
         (SELECT COUNT(*) FROM stops) AS stops,
         (SELECT COUNT(*) FROM line_directions) AS directions,
         (SELECT COUNT(*) FROM recordings WHERE is_current = 1) AS tracks`,
    );
    return row ?? { stops: 0, directions: 0, tracks: 0 };
  });
}

// ---------------------------------------------------------------------------
// Création indépendante des lignes (code + nom)
// ---------------------------------------------------------------------------

const MAX_LINE_NAME = 60;

/** "  Ségbé   -  Campus " -> "Ségbé - Campus" */
export function normalizeLineName(raw: string): string {
  const name = raw.trim().replace(/\s+/g, " ");
  if (name.length < 3) {
    throw new AppError(
      "VALIDATION_FAILED",
      "Donne un nom à la ligne (ex : Ségbé - Campus).",
    );
  }
  if (name.length > MAX_LINE_NAME) {
    throw new AppError(
      "VALIDATION_FAILED",
      `Le nom de la ligne est trop long (${MAX_LINE_NAME} caractères max).`,
    );
  }
  return name;
}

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
    if (existing) {
      throw new AppError("VALIDATION_FAILED", `La ligne ${code} existe déjà.`);
    }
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
    if (!line)
      throw new AppError(
        "DB_QUERY_FAILED",
        "Ligne introuvable après création.",
      );
    return line;
  });
}

/** Toutes les lignes, triées « naturellement » : L2 avant L12 avant L21. */
export async function listLines(db: SQLiteDatabase): Promise<LineRow[]> {
  return guardDb("Impossible de lire les lignes.", () =>
    db.getAllAsync<LineRow>("SELECT * FROM lines ORDER BY LENGTH(code), code"),
  );
}
