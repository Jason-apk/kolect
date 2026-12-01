// src/features/export/exportService.ts
// Assemble : lecture SQL -> mise en forme -> fichier prêt à partager.
import { AppError } from "@/core/errors";
import { timestampForFilename } from "@/core/format";
import type { SQLiteDatabase } from "expo-sqlite";
import {
  buildLineDirectionCsv,
  buildMembershipsCsv,
  buildNetworkStopsCsv,
  buildStopsTs,
  buildStopsTxt,
  groupMemberships,
} from "./exportBuilders";
import { queryLineDirectionData, queryMemberships, queryNetworkStops } from "./exportQueries";
import type { ExportFile } from "./shareFile";

export type StopsFormat = "csv" | "txt" | "ts";

const MIME: Record<StopsFormat, string> = {
  csv: "text/csv",
  txt: "text/plain",
  ts: "text/plain",
};

/** Arrêts du réseau entier (lineCode absent) ou d'une seule ligne. */
export async function exportStops(
  db: SQLiteDatabase,
  lineCode: string | undefined,
  format: StopsFormat,
): Promise<ExportFile> {
  const noData = new AppError("NO_DATA", "Aucun arrêt à exporter pour ce choix.");
  let content: string;

  if (format === "csv" && !lineCode) {
    const rows = await queryNetworkStops(db);
    if (rows.length === 0) throw noData;
    content = buildNetworkStopsCsv(rows);
  } else {
    const rows = await queryMemberships(db, lineCode);
    if (rows.length === 0) throw noData;
    if (format === "csv") content = buildMembershipsCsv(rows);
    else if (format === "txt") content = buildStopsTxt(groupMemberships(rows));
    else content = buildStopsTs(groupMemberships(rows));
  }

  return {
    filename: `arrets_${lineCode ?? "reseau"}_${timestampForFilename()}.${format}`,
    content,
    mimeType: MIME[format],
  };
}

/** CSV ordonné d'une ligne dans un sens : tracé + arrêts. */
export async function exportLineDirection(
  db: SQLiteDatabase,
  lineDirectionId: number,
): Promise<ExportFile> {
  const data = await queryLineDirectionData(db, lineDirectionId);
  if (data.track.length < 2) {
    throw new AppError(
      "NO_DATA",
      `Aucun tracé enregistré pour ${data.lineCode} ${data.direction}. Enregistre-le d'abord.`,
    );
  }
  return {
    filename: `${data.lineCode}_${data.direction}_ligne_${timestampForFilename()}.csv`,
    content: buildLineDirectionCsv(data),
    mimeType: "text/csv",
  };
}
