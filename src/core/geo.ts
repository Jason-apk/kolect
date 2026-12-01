// src/core/geo.ts — fonctions PURES (pas de GPS, pas de SQL) → faciles à tester.

export type LatLon = { lat: number; lon: number };
export type Fix = LatLon & { accuracyM: number };

const EARTH_RADIUS_M = 6_371_000;
const toRad = (deg: number) => (deg * Math.PI) / 180;

/** Distance entre deux points GPS, en mètres. */
export function haversineM(a: LatLon, b: LatLon): number {
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

// ---------------------------------------------------------------------------
// Moyenne de plusieurs mesures GPS (capture d'un arrêt)
// ---------------------------------------------------------------------------

/** Moyenne pondérée : une mesure précise (±3 m) pèse plus qu'une floue (±15 m). */
export function averageFixes(fixes: Fix[]) {
  let sumW = 0;
  let sumLat = 0;
  let sumLon = 0;
  let sumAcc = 0;
  for (const f of fixes) {
    const w = 1 / (Math.max(f.accuracyM, 1) * Math.max(f.accuracyM, 1));
    sumW += w;
    sumLat += f.lat * w;
    sumLon += f.lon * w;
    sumAcc += f.accuracyM;
  }
  return {
    lat: sumLat / sumW,
    lon: sumLon / sumW,
    accuracyM: sumAcc / fixes.length, // précision moyenne des mesures retenues
  };
}

/** Moyenne puis retrait des mesures aberrantes (> outlierM de la moyenne). */
export function robustAverage(fixes: Fix[], outlierM = 15) {
  const first = averageFixes(fixes);
  const kept = fixes.filter((f) => haversineM(f, first) <= outlierM);
  if (kept.length >= 3)
    return { ...averageFixes(kept), usedCount: kept.length };
  return { ...first, usedCount: fixes.length };
}

// ---------------------------------------------------------------------------
// Projection d'un point sur un tracé (pour ordonner les arrêts le long de la ligne)
// On travaille en mètres sur un plan local : très précis à l'échelle d'une ville.
// ---------------------------------------------------------------------------

export type Polyline = {
  origin: LatLon;
  xs: number[];
  ys: number[];
  cum: number[]; // distance cumulée depuis le début du tracé (m)
};

function toPlane(origin: LatLon, p: LatLon) {
  return {
    x: toRad(p.lon - origin.lon) * Math.cos(toRad(origin.lat)) * EARTH_RADIUS_M,
    y: toRad(p.lat - origin.lat) * EARTH_RADIUS_M,
  };
}

export function buildPolyline(points: LatLon[]): Polyline {
  const origin = points[0] ?? { lat: 0, lon: 0 };
  const xs: number[] = [];
  const ys: number[] = [];
  const cum: number[] = [];
  points.forEach((p, i) => {
    const { x, y } = toPlane(origin, p);
    xs.push(x);
    ys.push(y);
    cum.push(
      i === 0 ? 0 : cum[i - 1] + Math.hypot(x - xs[i - 1], y - ys[i - 1]),
    );
  });
  return { origin, xs, ys, cum };
}

/**
 * Trouve le point du tracé le plus proche de `p`.
 *  - distAlongM : position le long du tracé depuis le départ
 *  - offsetM    : distance entre `p` et le tracé (grand = arrêt suspect)
 */
export function projectOnPolyline(poly: Polyline, p: LatLon) {
  const n = poly.xs.length;
  if (n === 0) return { distAlongM: 0, offsetM: Infinity };
  const { x: px, y: py } = toPlane(poly.origin, p);
  if (n === 1) {
    return {
      distAlongM: 0,
      offsetM: Math.hypot(px - poly.xs[0], py - poly.ys[0]),
    };
  }

  let best = { distAlongM: 0, offsetM: Infinity };
  for (let i = 0; i < n - 1; i++) {
    const ax = poly.xs[i];
    const ay = poly.ys[i];
    const abx = poly.xs[i + 1] - ax;
    const aby = poly.ys[i + 1] - ay;
    const len2 = abx * abx + aby * aby;
    const t =
      len2 === 0
        ? 0
        : Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby) / len2));
    const offset = Math.hypot(px - (ax + t * abx), py - (ay + t * aby));
    if (offset < best.offsetM) {
      best = { offsetM: offset, distAlongM: poly.cum[i] + t * Math.sqrt(len2) };
    }
  }
  return best;
}
