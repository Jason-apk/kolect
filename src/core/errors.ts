// src/core/errors.ts
// Une seule façon de signaler une erreur dans toute l'app.
//  - code        : pour le débogage
//  - userMessage : phrase claire, affichable telle quelle à l'écran
//  - cause       : l'erreur technique d'origine (SQLite, GPS...)

export type ErrorCode =
  | "DB_INIT_FAILED"
  | "DB_QUERY_FAILED"
  | "STOP_NOT_FOUND"
  | "VALIDATION_FAILED"
  | "RECORDING_ACTIVE"
  | "GPS_PERMISSION_DENIED"
  | "GPS_UNAVAILABLE"
  | "NO_DATA"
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

/** Transforme n'importe quelle erreur attrapée en AppError affichable. */
export function toAppError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  console.error("[unexpected error]", error);
  return new AppError("UNKNOWN", "Une erreur inattendue est survenue.", error);
}

/**
 * Enveloppe une opération SQL : si elle échoue pour une raison technique,
 * on remonte une AppError avec un message clair. Les AppError "métier"
 * levées à l'intérieur passent telles quelles.
 */
export async function guardDb<T>(
  userMessage: string,
  action: () => Promise<T>,
): Promise<T> {
  try {
    return await action();
  } catch (cause) {
    if (cause instanceof AppError) throw cause;
    console.error("[db]", cause);
    throw new AppError("DB_QUERY_FAILED", userMessage, cause);
  }
}
