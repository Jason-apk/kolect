// src/features/export/csv.ts
export type Cell = string | number | null | undefined;

function escapeCell(cell: Cell): string {
  if (cell === null || cell === undefined) return "";
  const s = String(cell);
  // Un champ contenant , " ou un retour à la ligne est entouré de guillemets.
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(header: string[], rows: Cell[][]): string {
  return [header, ...rows].map((r) => r.map(escapeCell).join(",")).join("\n") + "\n";
}
