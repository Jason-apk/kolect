// src/features/recording/useRecorder.ts
// Pilote l'enregistrement d'un tracé côté écran. L'ÉTAT VIT EN BASE (table
// recordings) : si l'app est fermée puis rouverte, l'enregistrement en cours
// est retrouvé automatiquement.
import { AppError } from "@/core/errors";
import {
  listStopsOfLineDirection,
  resetOrders,
  type LineDirectionStop,
} from "@/features/stops/stopsRepository";
import { useSQLiteContext } from "expo-sqlite";
import { useCallback, useEffect, useState } from "react";
import { isTrackingRunning, startTracking, stopTracking } from "./locationTask";
import {
  completeRecording,
  discardRecording,
  getActiveRecording,
  getCurrentRecordingSummary,
  getRecordingStats,
  promoteRecording,
  startRecording,
  type ActiveRecording,
  type RecordingStats,
} from "./recordingRepository";

const MIN_POINTS = 10; // en dessous, le tracé est considéré inutilisable

export type FinishResult = { saved: boolean; pointsCount: number };

export function useRecorder() {
  const db = useSQLiteContext();
  const [loading, setLoading] = useState(true);
  const [active, setActive] = useState<ActiveRecording | null>(null);
  const [stats, setStats] = useState<RecordingStats | null>(null);
  const [orderedStops, setOrderedStops] = useState<LineDirectionStop[]>([]);
  const [trackingRunning, setTrackingRunning] = useState(true);
  const [now, setNow] = useState(Date.now());

  const refresh = useCallback(async () => {
    const rec = await getActiveRecording(db);
    setActive(rec);
    if (!rec) {
      setStats(null);
      setOrderedStops([]);
      return;
    }
    setStats(await getRecordingStats(db, rec.id));
    setTrackingRunning(await isTrackingRunning());
    if (rec.with_stops === 1) {
      const all = await listStopsOfLineDirection(db, rec.line_direction_id);
      setOrderedStops(all.filter((s) => s.ordre !== null));
    }
  }, [db]);

  // Chargement initial
  useEffect(() => {
    refresh()
      .catch((e) => console.error("[recorder] refresh", e))
      .finally(() => setLoading(false));
  }, [refresh]);

  // Horloge (1 s) et rafraîchissement des stats (3 s) tant qu'on enregistre
  const activeId = active?.id;
  useEffect(() => {
    if (activeId === undefined) return;
    const clock = setInterval(() => setNow(Date.now()), 1000);
    const poll = setInterval(() => {
      refresh().catch((e) => console.error("[recorder] refresh", e));
    }, 3000);
    return () => {
      clearInterval(clock);
      clearInterval(poll);
    };
  }, [activeId, refresh]);

  const start = useCallback(
    async (lineDirectionId: number, withStops: boolean) => {
      const id = await startRecording(db, lineDirectionId, withStops);
      try {
        await startTracking();
      } catch (e) {
        await discardRecording(db, id); // pas de GPS = pas d'enregistrement fantôme
        throw e;
      }
      await refresh();
    },
    [db, refresh],
  );

  /** Relance le GPS si l'enregistrement existe mais que le suivi s'est arrêté. */
  const resumeTracking = useCallback(async () => {
    await startTracking();
    await refresh();
  }, [refresh]);

  /**
   * Termine l'enregistrement. `confirmReplace` est appelée UNIQUEMENT s'il
   * existe déjà un tracé officiel : elle doit renvoyer true pour le remplacer.
   */
  const finish = useCallback(
    async (
      confirmReplace: (oldPoints: number, newPoints: number) => Promise<boolean>,
    ): Promise<FinishResult | null> => {
      if (!active) return null;
      await stopTracking();
      const { pointsCount } = await getRecordingStats(db, active.id);

      if (pointsCount < MIN_POINTS) {
        await discardRecording(db, active.id);
        await refresh();
        throw new AppError(
          "VALIDATION_FAILED",
          `Seulement ${pointsCount} point(s) enregistré(s) : tracé abandonné. Vérifie la localisation et réessaie.`,
        );
      }

      await completeRecording(db, active.id);
      const existing = await getCurrentRecordingSummary(db, active.line_direction_id);
      if (existing) {
        const replace = await confirmReplace(existing.pointsCount, pointsCount);
        if (!replace) {
          await discardRecording(db, active.id);
          await refresh();
          return { saved: false, pointsCount };
        }
      }
      await promoteRecording(db, active.id);
      await refresh();
      return { saved: true, pointsCount };
    },
    [db, active, refresh],
  );

  /** Abandonne tout : arrête le GPS, supprime le tracé et les ordres de cette session. */
  const abandon = useCallback(async () => {
    if (!active) return;
    await stopTracking();
    await discardRecording(db, active.id);
    if (active.with_stops === 1) await resetOrders(db, active.line_direction_id);
    await refresh();
  }, [db, active, refresh]);

  return {
    loading,
    active,
    stats,
    orderedStops,
    trackingRunning,
    elapsedMs: active ? now - active.started_at : 0,
    refresh,
    start,
    resumeTracking,
    finish,
    abandon,
  };
}

export type Recorder = ReturnType<typeof useRecorder>;
