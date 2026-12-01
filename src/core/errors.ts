// src/core/errors.ts
// Une seule façon de signaler une erreur "métier" dans toute l'app.
// - code        : pour le débogage / les tests  (ex: "STOP_NOT_FOUND")
// - userMessage : phrase claire affichable telle quelle à l'écran
// - cause       : l'erreur technique d'origine (SQLite, GPS...) pour les logs

export type ErrorCode =
  | "DB_INIT_FAILED"
  | "DB_QUERY_FAILED"
  | "STOP_NOT_FOUND"
  | "GPS_PERMISSION_DENIED"
  | "GPS_UNAVAILABLE"
  | "EXPORT_FAILED"
  | "UNKNOWN";

export class AppError extends Error {
  constructor(
    public readonly code: ErrorCode,
    public readonly userMessage: string,
    public readonly cause?: unknown,
  ) {
    super(userMessage);
    this.name = "AppError";
  }
}

/** Transforme N'IMPORTE QUELLE erreur attrapée en AppError affichable. */
export function toAppError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  console.error("[unexpected error]", error); // visible dans les logs Metro
  return new AppError("UNKNOWN", "Une erreur inattendue est survenue.", error);
}
