// src/features/recording/locationTask.ts
// Suivi GPS en ARRIÈRE-PLAN. Ce fichier doit être importé au démarrage de
// l'app (voir app/_layout.tsx) : TaskManager.defineTask doit s'exécuter au
// niveau du module, pas dans un composant.
import { AppError } from "@/core/errors";
import { getBackgroundDb } from "@/db/database";
import * as Location from "expo-location";
import * as TaskManager from "expo-task-manager";
import { appendTrackPoints, getActiveRecording } from "./recordingRepository";

export const LOCATION_TASK_NAME = "rezo-collect-track-task";

// Points plus flous que ça = ignorés (bruit GPS, tunnel, intérieur).
const MAX_ACCURACY_M = 30;

TaskManager.defineTask<{ locations: Location.LocationObject[] }>(
  LOCATION_TASK_NAME,
  async ({ data, error }) => {
    if (error) {
      console.error("[location task]", error);
      return;
    }
    try {
      const db = await getBackgroundDb();
      const active = await getActiveRecording(db);
      if (!active) return; // plus d'enregistrement : rien à écrire

      const points = (data?.locations ?? [])
        .filter((l) => (l.coords.accuracy ?? 0) <= MAX_ACCURACY_M)
        .map((l) => ({
          lat: l.coords.latitude,
          lon: l.coords.longitude,
          accuracyM: l.coords.accuracy ?? null,
          speedMs: l.coords.speed ?? null,
          recordedAt: l.timestamp,
        }));
      // Les positions arrivent par lot : on les écrit en UNE transaction.
      await appendTrackPoints(db, active.id, points);
    } catch (e) {
      console.error("[location task] écriture impossible", e);
    }
  },
);

export async function startTracking(): Promise<void> {
  const fg = await Location.requestForegroundPermissionsAsync();
  if (fg.status !== "granted") {
    throw new AppError("GPS_PERMISSION_DENIED", "Autorise la localisation pour enregistrer le tracé.");
  }
  const bg = await Location.requestBackgroundPermissionsAsync();
  if (bg.status !== "granted") {
    throw new AppError(
      "GPS_PERMISSION_DENIED",
      "Choisis la localisation « Toujours autoriser » : sinon le tracé s'arrête quand l'écran se verrouille.",
    );
  }
  await Location.startLocationUpdatesAsync(LOCATION_TASK_NAME, {
    accuracy: Location.Accuracy.BestForNavigation,
    distanceInterval: 5, // un point tous les ~5 m...
    timeInterval: 2000, // ...ou toutes les 2 s (Android)
    pausesUpdatesAutomatically: false,
    showsBackgroundLocationIndicator: true,
    foregroundService: {
      notificationTitle: "REZO Collecte",
      notificationBody: "Enregistrement du tracé en cours…",
      notificationColor: "#5C7CE0",
    },
  });
}

export async function stopTracking(): Promise<void> {
  if (await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK_NAME)) {
    await Location.stopLocationUpdatesAsync(LOCATION_TASK_NAME);
  }
}

export async function isTrackingRunning(): Promise<boolean> {
  return Location.hasStartedLocationUpdatesAsync(LOCATION_TASK_NAME);
}
