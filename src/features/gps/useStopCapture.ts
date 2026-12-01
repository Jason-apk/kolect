// src/features/gps/useStopCapture.ts
// Capture d'un arrêt, en 2 temps :
//  1) DÈS L'OUVERTURE de l'écran, le GPS démarre et affiche la qualité du signal
//     en direct (le GPS met 30-60 s à se stabiliser : on lui laisse ce temps).
//  2) « Capturer » = fenêtre de mesure de 10 s, puis résumé robuste en UNE position.
import { toAppError } from "@/core/errors";
import { summarizeFixes, type Fix } from "@/core/geo";
import * as Location from "expo-location";
import { useCallback, useEffect, useRef, useState } from "react";

const MEASURE_MS = 10_000; // durée de la fenêtre de mesure
const MAX_FIX_ACCURACY_M = 50; // une mesure plus floue que ça est ignorée
export const WEAK_ACCURACY_M = 25; // au-delà : "précision faible"

export type CapturedPosition = {
  lat: number;
  lon: number;
  accuracyM: number;
  samplesCount: number;
};
export type CaptureStatus = "idle" | "measuring" | "done" | "error";

export function useStopCapture() {
  const [signalAccuracyM, setSignalAccuracyM] = useState<number | null>(null);
  const [permissionError, setPermissionError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0); // incrémenté pour relancer la demande de permission
  const [status, setStatus] = useState<CaptureStatus>("idle");
  const [progress, setProgress] = useState(0); // 0 → 1 pendant la mesure
  const [result, setResult] = useState<CapturedPosition | null>(null);
  const [error, setError] = useState<string | null>(null);

  const measuringRef = useRef(false);
  const windowRef = useRef<Fix[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // 1) Signal en direct, dès l'ouverture de l'écran
  useEffect(() => {
    let cancelled = false;
    let subscription: Location.LocationSubscription | null = null;

    (async () => {
      try {
        const perm = await Location.requestForegroundPermissionsAsync();
        if (perm.status !== "granted") {
          if (!cancelled) setPermissionError("Autorise la localisation pour capturer un arrêt.");
          return;
        }
        if (!cancelled) setPermissionError(null);
        const sub = await Location.watchPositionAsync(
          {
            accuracy: Location.Accuracy.BestForNavigation,
            timeInterval: 1000,
            distanceInterval: 0,
          },
          (loc) => {
            const accuracy = loc.coords.accuracy ?? null;
            setSignalAccuracyM(accuracy);
            if (measuringRef.current && accuracy !== null && accuracy <= MAX_FIX_ACCURACY_M) {
              windowRef.current.push({
                lat: loc.coords.latitude,
                lon: loc.coords.longitude,
                accuracyM: accuracy,
              });
            }
          },
        );
        if (cancelled) sub.remove();
        else subscription = sub;
      } catch (e) {
        if (!cancelled) setPermissionError(toAppError(e).userMessage);
      }
    })();

    return () => {
      cancelled = true;
      subscription?.remove();
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [attempt]);

  // 2) Fin de la fenêtre de mesure
  const finishMeasure = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
    measuringRef.current = false;

    const summary = summarizeFixes(windowRef.current);
    if (!summary) {
      setError(
        "Pas assez de mesures fiables. Avance à découvert, patiente quelques secondes, puis réessaie.",
      );
      setStatus("error");
      return;
    }
    setResult({
      lat: summary.lat,
      lon: summary.lon,
      accuracyM: summary.accuracyM,
      samplesCount: summary.usedCount,
    });
    setStatus("done");
  }, []);

  const capture = useCallback(() => {
    if (measuringRef.current) return;
    windowRef.current = [];
    measuringRef.current = true;
    setStatus("measuring");
    setProgress(0);
    setResult(null);
    setError(null);

    const startedAt = Date.now();
    timerRef.current = setInterval(() => {
      const p = Math.min(1, (Date.now() - startedAt) / MEASURE_MS);
      setProgress(p);
      if (p >= 1) finishMeasure();
    }, 200);
  }, [finishMeasure]);

  const reset = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
    measuringRef.current = false;
    setStatus("idle");
    setProgress(0);
    setResult(null);
    setError(null);
  }, []);

  const retryPermission = useCallback(() => setAttempt((n) => n + 1), []);

  return {
    signalAccuracyM,
    permissionError,
    retryPermission,
    status,
    progress,
    result,
    error,
    capture,
    reset,
  };
}

export type StopCapture = ReturnType<typeof useStopCapture>;
