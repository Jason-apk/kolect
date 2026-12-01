import type { Direction } from "@/db/types";

// src/core/format.ts — petits utilitaires d'affichage et de texte.

/** Nom normalisé pour détecter les doublons : "  Arrêt  L'Union " -> "arret l'union" */
export function toNameKey(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // retire les accents
    .replace(/[’‘`´]/g, "'") // apostrophes typographiques -> simple
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

const pad = (n: number) => String(n).padStart(2, "0");

export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

export function formatMeters(m: number): string {
  return m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(2)} km`;
}

/** 20261130-2104 : pour nommer les fichiers exportés. */
export function timestampForFilename(d = new Date()): string {
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
}

export type AccuracyLevel = "good" | "ok" | "bad";

export function gradeAccuracy(accuracyM: number): { label: string; level: AccuracyLevel } {
  if (accuracyM <= 5) return { label: "Excellente", level: "good" };
  if (accuracyM <= 10) return { label: "Bonne", level: "good" };
  if (accuracyM <= 15) return { label: "Correcte", level: "ok" };
  return { label: "Faible", level: "bad" };
}

// ---------------------------------------------------------------------------
// Libellés des sens, déduits du nom de la ligne "Départ - Terminus"
//   "Ségbé - Campus" : aller = "Ségbé → Campus", retour = "Campus → Ségbé"
// ---------------------------------------------------------------------------
export function splitLineName(name: string | null): [string, string] | null {
  if (!name) return null;
  const parts = name.split(/\s+[-–—]\s+/); // tiret ENTOURÉ d'espaces
  if (parts.length !== 2) return null;
  const from = parts[0].trim();
  const to = parts[1].trim();
  return from && to ? [from, to] : null;
}

export function directionLabel(lineName: string | null, direction: Direction): string {
  const ends = splitLineName(lineName);
  if (!ends) return direction === "aller" ? "Aller" : "Retour";
  return direction === "aller" ? `${ends[0]} → ${ends[1]}` : `${ends[1]} → ${ends[0]}`;
}
