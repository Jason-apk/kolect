// src/features/export/exportBuilders.ts
// Mise en forme PURE des exports (aucun accès base de données) : on donne des
// lignes, on reçoit du texte. C'est ici que tu modifies un format de fichier.
import { buildPolyline, projectOnPolyline } from "@/core/geo";
import type { Direction } from "@/db/types";
import { toCsv, type Cell } from "./csv";
import type { LineDirectionExportData, MembershipRow, NetworkStopRow } from "./exportQueries";

// ⚠ À adapter si ton type local change de nom dans l'app REZO.
export const TS_TYPE_NAME = "L12Stop";
export const TS_TYPE_IMPORT = 'import { L12Stop } from "@/types";';

const OFFSET_WARN_M = 40; // un arrêt à plus de 40 m du tracé est signalé

const round6 = (n: number) => Number(n.toFixed(6));
const round1 = (n: number) => Number(n.toFixed(1));

// --- Regroupement par (ligne, sens) ----------------------------------------

export type LineDirectionGroup = {
  lineCode: string;
  direction: Direction;
  stops: MembershipRow[];
};

export function groupMemberships(rows: MembershipRow[]): LineDirectionGroup[] {
  const groups = new Map<string, LineDirectionGroup>();
  for (const r of rows) {
    const key = `${r.line_code}|${r.direction}`;
    let group = groups.get(key);
    if (!group) {
      group = { lineCode: r.line_code, direction: r.direction, stops: [] };
      groups.set(key, group);
    }
    group.stops.push(r);
  }
  return [...groups.values()];
}

// --- Arrêts : CSV ------------------------------------------------------------

/** Réseau entier : un arrêt = une ligne, avec la liste de ses lignes. */
export function buildNetworkStopsCsv(rows: NetworkStopRow[]): string {
  return toCsv(
    ["stop_code", "nom", "lat", "lon", "accuracy_m", "lignes"],
    rows.map((r) => [r.stop_code, r.name, round6(r.lat), round6(r.lon), r.accuracy_m, r.lines]),
  );
}

/** Par ligne : un arrêt par (ligne, sens), ordonné. */
export function buildMembershipsCsv(rows: MembershipRow[]): string {
  return toCsv(
    ["ligne", "sens", "ordre", "stop_code", "nom", "lat", "lon", "accuracy_m"],
    rows.map((r) => [
      r.line_code,
      r.direction,
      r.ordre,
      r.stop_code,
      r.name,
      round6(r.lat),
      round6(r.lon),
      r.accuracy_m,
    ]),
  );
}

// --- Arrêts : TXT (lisible à l'œil) -------------------------------------------

export function buildStopsTxt(groups: LineDirectionGroup[]): string {
  return (
    groups
      .map((g) => {
        const head = `== ${g.lineCode} ${g.direction} (${g.stops.length} arrêts) ==`;
        const lines = g.stops.map(
          (s) =>
            `${s.ordre ?? "?"}. ${s.name} [${s.stop_code}]  ${s.lat.toFixed(6)}, ${s.lon.toFixed(6)}  ±${Math.round(s.accuracy_m ?? 0)} m`,
        );
        return [head, ...lines].join("\n");
      })
      .join("\n\n") + "\n"
  );
}

// --- Arrêts : TS (format local de l'app REZO) ---------------------------------

export function buildStopsTs(groups: LineDirectionGroup[], now = new Date()): string {
  const blocks = groups.map((g) => {
    const varName = `${g.lineCode.replace(/[^A-Za-z0-9_]/g, "_")}_stops_${g.direction}`;
    let lastOrder = Math.max(0, ...g.stops.map((s) => s.ordre ?? 0));
    const missing = g.stops.filter((s) => s.ordre === null).length;

    const items = g.stops.map((s) => {
      const ordre = s.ordre ?? ++lastOrder; // sans ordre collecté : numéroté à la suite
      return `  { id: ${JSON.stringify(s.stop_code)}, nom: ${JSON.stringify(s.name)}, lat: ${round6(s.lat)}, lon: ${round6(s.lon)}, ordre: ${ordre} },`;
    });
    const warning =
      missing > 0
        ? `// ⚠ ${missing} arrêt(s) sans ordre collecté : numérotés à la suite, à vérifier.\n`
        : "";
    return `${warning}export const ${varName}: ${TS_TYPE_NAME} = [\n${items.join("\n")}\n];\n`;
  });
  return [`// Généré par REZO Collecte — ${now.toISOString()}`, TS_TYPE_IMPORT, "", ...blocks].join(
    "\n",
  );
}

// --- Ligne + sens : CSV ordonné (tracé + arrêts) -------------------------------

export function buildLineDirectionCsv(data: LineDirectionExportData): string {
  const poly = buildPolyline(data.track);

  // 1) Pour chaque arrêt : où se situe-t-il le long du tracé ?
  const projected = data.stops.map((stop) => ({
    stop,
    ...projectOnPolyline(poly, stop),
  }));
  const rankById = new Map(
    [...projected]
      .sort((a, b) => a.distAlongM - b.distAlongM)
      .map((p, i) => [p.stop.id, i + 1] as const),
  );

  // 2) Ordre officiel : celui collecté si TOUS les arrêts en ont un,
  //    sinon celui déduit de la position sur le tracé.
  const allOrdered = projected.length > 0 && projected.every((p) => p.stop.ordre !== null);

  type Row = { dist: number; kind: 0 | 1; cells: Cell[] };
  const rows: Row[] = [];

  data.track.forEach((p, i) => {
    rows.push({
      dist: poly.cum[i],
      kind: 1,
      cells: ["shape", "", "", "", "", round6(p.lat), round6(p.lon), round1(poly.cum[i]), "", p.accuracy_m, ""],
    });
  });

  for (const p of projected) {
    const rank = rankById.get(p.stop.id) ?? 0;
    const ordre = allOrdered ? p.stop.ordre : rank;
    const warnings: string[] = [];
    if (p.offsetM > OFFSET_WARN_M) warnings.push(`loin du tracé (${Math.round(p.offsetM)} m)`);
    if (allOrdered && rank !== p.stop.ordre) warnings.push("ordre collecté ≠ ordre sur le tracé");

    rows.push({
      dist: p.distAlongM,
      kind: 0, // à distance égale, l'arrêt passe avant le point de tracé
      cells: [
        "stop",
        p.stop.stop_code,
        p.stop.name,
        ordre,
        allOrdered ? "collecte" : "projection",
        round6(p.stop.lat),
        round6(p.stop.lon),
        round1(p.distAlongM),
        round1(p.offsetM),
        p.stop.accuracy_m,
        warnings.join(" | "),
      ],
    });
  }

  rows.sort((a, b) => a.dist - b.dist || a.kind - b.kind);

  return toCsv(
    ["seq", "type", "stop_code", "nom", "ordre", "ordre_source", "lat", "lon", "dist_m", "offset_m", "accuracy_m", "warning"],
    rows.map((r, i) => [i + 1, ...r.cells]),
  );
}
