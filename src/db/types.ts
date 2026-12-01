// src/db/types.ts
// Le reflet EXACT des colonnes SQL (snake_case). Si tu changes une table dans
// migrations.ts, tu mets à jour le type correspondant ici.

export type Direction = "aller" | "retour";
export const DIRECTION_LABEL: Record<Direction, string> = {
  aller: "Aller",
  retour: "Retour",
};

export type LineRow = {
  id: number;
  code: string;
  name: string | null;
  created_at: number;
};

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

export type TrackPointRow = {
  lat: number;
  lon: number;
  accuracy_m: number | null;
  speed_ms: number | null;
  recorded_at: number;
};
