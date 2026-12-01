// src/features/gps/useStopCapture.ts
// Capture d'un arrêt avec précision maximale : on collecte plusieurs mesures
// GPS fiables, on retire les aberrantes, puis on moyenne (pondérée).
import { AppError, toAppError } from "@/core/errors";
import { robustAverage, type Fix } from "@/core/geo";
import * as Location from "expo-location";
import { useCallback, useEffect, useRef, useState } from "react";

const TARGET_FIXES = 8; // mesures fiables visées
const MIN_FIXES = 3; // minimum pour accepter un résultat
const MAX_ACCEPTED_ACCURACY_M = 15; // une mesure plus floue est ignorée
const TIMEOUT_MS = 45_000;

export type CapturedPosition = {
  lat: number;
  lon: number;
  accuracyM: number;
  samplesCount: number;
};
export type CaptureStatus = "idle" | "capturing" | "done" | "error";

export function useStopCapture() {
  const [status, setStatus] = useState<CaptureStatus>("idle");
  const [collected, setCollected] = useState(0);
  const [currentAccuracyM, setCurrentAccuracyM] = useState<number | null>(null);
  const [result, setResult] = useState<CapturedPosition | null>(null);
  const [error, setError] = useState<string | null>(null);

  const activeRef = useRef(false);
  const fixesRef = useRef<Fix[]>([]);
  const subRef = useRef<Location.LocationSubscription | null>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cleanup = useCallback(() => {
    activeRef.current = false;
    subRef.current?.remove();
    subRef.current = null;
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    timeoutRef.current = null;
  }, []);

  const finish = useCallback(() => {
    if (!activeRef.current) return;
    cleanup();
    const fixes = fixesRef.current;
    if (fixes.length < MIN_FIXES) {
      setError(
        `Signal trop faible (${fixes.length} mesure(s) fiable(s) sur ${MIN_FIXES} minimum). Place-toi à découvert et réessaie.`,
      );
      setStatus("error");
      return;
    }
    const avg = robustAverage(fixes);
    setResult({
      lat: avg.lat,
      lon: avg.lon,
      accuracyM: avg.accuracyM,
      samplesCount: avg.usedCount,
    });
    setStatus("done");
  }, [cleanup]);

  const start = useCallback(async () => {
    cleanup();
    fixesRef.current = [];
    setCollected(0);
    setCurrentAccuracyM(null);
    setResult(null);
    setError(null);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== "granted") {
        throw new AppError(
          "GPS_PERMISSION_DENIED",
          "Autorise la localisation pour capturer la position de l'arrêt.",
        );
      }
      activeRef.current = true;
      setStatus("capturing");
      subRef.current = await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.BestForNavigation,
          timeInterval: 1000,
          distanceInterval: 0,
        },
        (loc) => {
          if (!activeRef.current) return;
          const accuracy = loc.coords.accuracy ?? Infinity;
          setCurrentAccuracyM(Number.isFinite(accuracy) ? accuracy : null);
          if (accuracy > MAX_ACCEPTED_ACCURACY_M) return;
          fixesRef.current.push({
            lat: loc.coords.latitude,
            lon: loc.coords.longitude,
            accuracyM: accuracy,
          });
          setCollected(fixesRef.current.length);
          if (fixesRef.current.length >= TARGET_FIXES) finish();
        },
      );
      timeoutRef.current = setTimeout(finish, TIMEOUT_MS);
    } catch (e) {
      cleanup();
      setError(toAppError(e).userMessage);
      setStatus("error");
    }
  }, [cleanup, finish]);

  const reset = useCallback(() => {
    cleanup();
    fixesRef.current = [];
    setStatus("idle");
    setCollected(0);
    setCurrentAccuracyM(null);
    setResult(null);
    setError(null);
  }, [cleanup]);

  useEffect(() => cleanup, [cleanup]); // arrête le GPS si on quitte l'écran

  return {
    status,
    collected,
    target: TARGET_FIXES,
    currentAccuracyM,
    result,
    error,
    start,
    reset,
  };
}

export type StopCapture = ReturnType<typeof useStopCapture>;
