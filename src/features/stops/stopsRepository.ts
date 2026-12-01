// src/features/stops/stopsRepository.ts
// ---------------------------------------------------------------------------
// REPOSITORY = la SEULE couche qui écrit du SQL pour les arrêts.
// Les écrans appellent ces fonctions, ils ne voient jamais une requête.
// Chaque fonction reçoit `db` en paramètre → testable, et utilisable aussi
// bien depuis l'UI (useSQLiteContext) que depuis la tâche GPS (getBackgroundDb).
// ---------------------------------------------------------------------------
import { AppError } from "@/core/errors";
import type { SQLiteDatabase } from "expo-sqlite";

// --- Types : le reflet EXACT des colonnes SQL (snake_case) -----------------
export type StopRow = {
  id: number;
  stop_code: string;
  name: string;
  name_key: string;
  lat: number;
  lon: number;
  accuracy_m: number | null;
  samples_count: number;
  created_at: number;
  updated_at: number;
};

export type Direction = "aller" | "retour";

// Ce que l'écran "Collecter un arrêt" fournit au moment de sauvegarder.
export type NewStopInput = {
  name: string;
  lat: number;
  lon: number;
  accuracyM: number;
  samplesCount: number;
  // Les (ligne, sens) desservis par cet arrêt. Aucun ordre ici.
  served: { lineCode: string; direction: Direction }[];
};

// --- Utilitaire pur : normaliser un nom pour détecter les doublons ---------
export function toNameKey(name: string): string {
  // TODO: trim, minuscules, retirer les accents (indice : normalize("NFD")
  //       puis supprimer les diacritiques), réduire les espaces multiples.
  //       Résultat attendu : "  Arrêt  L'Union " -> "arret l'union"
  throw new Error("TODO");
}

// --- Lecture ---------------------------------------------------------------
export async function findStopsByName(
  db: SQLiteDatabase,
  name: string,
): Promise<StopRow[]> {
  // TODO: SELECT * FROM stops WHERE name_key = ?  (paramètre lié avec toNameKey)
  //       Utilise db.getAllAsync<StopRow>(sql, param)
  throw new Error("TODO");
}

// --- Écriture : création --------------------------------------------------
export async function createStop(
  db: SQLiteDatabase,
  input: NewStopInput,
): Promise<StopRow> {
  // TODO (dans UNE transaction : db.withTransactionAsync) :
  //  1. générer stop_code : prochain numéro libre, format "C0001"
  //  2. INSERT INTO stops (...) VALUES (?, ?, ...)   → result.lastInsertRowId
  //  3. pour chaque (lineCode, direction) de input.served :
  //       - getOrCreateLine, getOrCreateLineDirection  (fonctions à écrire)
  //       - INSERT OR IGNORE INTO line_direction_stops (line_direction_id, stop_id)
  //  4. renvoyer la ligne créée (getFirstAsync)
  // En cas d'échec SQL : throw new AppError("DB_QUERY_FAILED", "...", cause)
  throw new AppError("UNKNOWN", "TODO", undefined);
}

// --- Écriture : écrasement (APRÈS confirmation de l'utilisateur) -----------
export async function overwriteStop(
  db: SQLiteDatabase,
  stopId: number,
  input: NewStopInput,
): Promise<StopRow> {
  // TODO (transaction) :
  //  1. UPDATE stops SET name, name_key, lat, lon, accuracy_m, samples_count, updated_at
  //  2. REMPLACER l'appartenance aux lignes : DELETE puis ré-INSERT dans
  //     line_direction_stops  ⚠ attention : cela efface les `ordre` collectés !
  //     → question à trancher : on conserve l'ordre des (ligne, sens) inchangés ?
  throw new AppError("UNKNOWN", "TODO", undefined);
}
