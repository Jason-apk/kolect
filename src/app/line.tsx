// src/app/line.tsx — Collecter le tracé d'une ligne : on CHOISIT la ligne, puis on enregistre.
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { DirectionToggle } from "@/components/DirectionToggle";
import { Dropdown } from "@/components/Dropdown";
import { Screen } from "@/components/Screen";
import { directionLabel, formatDuration } from "@/core/format";
import { askChoice, showError } from "@/core/ui";
import type { Direction, LineRow } from "@/db/types";
import {
  getOrCreateLineDirectionId,
  listLineDirectionSummaries,
  listLines,
  type LineDirectionSummary,
} from "@/features/lines/linesRepository";
import type { ActiveRecording } from "@/features/recording/recordingRepository";
import { StopPickerModal } from "@/features/recording/StopPickerModal";
import { useRecorder, type Recorder } from "@/features/recording/useRecorder";
import { countOrderedStops, resetOrders, undoLastOrder } from "@/features/stops/stopsRepository";
import { colors, fontSize, spacing } from "@/theme/tokens";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useSQLiteContext } from "expo-sqlite";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, StyleSheet, Switch, Text, View } from "react-native";

export default function CollectLineScreen() {
  const recorder = useRecorder();
  return (
    <Screen title="Collecter un tracé">
      {recorder.loading ? (
        <ActivityIndicator color={colors.primary} />
      ) : recorder.active ? (
        <RecordingView recorder={recorder} active={recorder.active} />
      ) : (
        <SetupView recorder={recorder} />
      )}
    </Screen>
  );
}

// ---------------------------------------------------------------------------
// Avant l'enregistrement : choix de la ligne (liste), du sens, avec/sans arrêts
// ---------------------------------------------------------------------------
function SetupView({ recorder }: { recorder: Recorder }) {
  const db = useSQLiteContext();
  const router = useRouter();
  // Arrive pré-rempli quand on touche une ligne depuis l'accueil.
  const { lineId: lineIdParam } = useLocalSearchParams<{ lineId?: string }>();

  const [lines, setLines] = useState<LineRow[]>([]);
  const [summaries, setSummaries] = useState<LineDirectionSummary[]>([]);
  const [lineId, setLineId] = useState<number | null>(lineIdParam ? Number(lineIdParam) : null);
  const [direction, setDirection] = useState<Direction>("aller");
  const [withStops, setWithStops] = useState(false);
  const [starting, setStarting] = useState(false);

  useFocusEffect(
    useCallback(() => {
      Promise.all([listLines(db), listLineDirectionSummaries(db)])
        .then(([l, s]) => {
          setLines(l);
          setSummaries(s);
        })
        .catch(showError);
    }, [db]),
  );

  const line = lines.find((l) => l.id === lineId) ?? null;
  const pointsOf = useCallback(
    (d: Direction) =>
      summaries.find((s) => s.line_id === lineId && s.direction === d)?.points_count ?? 0,
    [summaries, lineId],
  );

  // Sens proposé automatiquement : celui qui n'a pas encore de tracé.
  useEffect(() => {
    if (lineId === null) return;
    setDirection(pointsOf("aller") > 0 && pointsOf("retour") === 0 ? "retour" : "aller");
  }, [lineId, pointsOf]);

  const badge = (d: Direction) => (pointsOf(d) > 0 ? `✓ ${pointsOf(d)} pts` : "pas encore de tracé");

  async function handleStart() {
    if (!line) return;
    try {
      setStarting(true);
      const ldId = await getOrCreateLineDirectionId(db, line.id, direction);

      if (withStops) {
        const ordered = await countOrderedStops(db, ldId);
        if (ordered > 0) {
          const choice = await askChoice(
            "Un ordre existe déjà",
            `${line.code} (${directionLabel(line.name, direction)}) a déjà ${ordered} arrêt(s) ordonné(s).\n\nContinuer effacera cet ordre et le remplacera par celui que tu vas enregistrer.`,
            [
              { label: "Effacer et démarrer", value: "go", style: "destructive" },
              { label: "Annuler", value: "cancel", style: "cancel" },
            ],
          );
          if (choice === "cancel") return;
          await resetOrders(db, ldId);
        }
      }
      await recorder.start(ldId, withStops);
    } catch (e) {
      showError(e);
    } finally {
      setStarting(false);
    }
  }

  return (
    <>
      <Card title="Quelle ligne ?">
        <Dropdown
          placeholder="Choisir une ligne"
          options={lines.map((l) => ({ value: l.id, label: `${l.code} · ${l.name ?? ""}` }))}
          value={lineId}
          onChange={setLineId}
          empty={{
            text: "Aucune ligne enregistrée. Crée d'abord une ligne.",
            actionLabel: "Créer une ligne",
            onAction: () => router.push("/line-new"),
          }}
        />
      </Card>

      {line ? (
        <>
          <Card title="Quel sens ?">
            <DirectionToggle
              value={direction}
              onChange={setDirection}
              labels={{
                aller: directionLabel(line.name, "aller"),
                retour: directionLabel(line.name, "retour"),
              }}
              badges={{ aller: badge("aller"), retour: badge("retour") }}
            />
          </Card>

          <Card title="Mode">
            <View style={styles.switchRow}>
              <View style={styles.switchText}>
                <Text style={styles.strong}>Avec arrêts</Text>
                <Text style={styles.hint}>
                  Tu touches « Arrêt atteint » à chaque arrêt : l'ordre est enregistré.
                </Text>
              </View>
              <Switch value={withStops} onValueChange={setWithStops} />
            </View>
          </Card>

          <Text style={styles.hint}>
            Monte au terminus de départ, appuie sur Démarrer, puis verrouille l'écran si tu veux : le
            tracé continue en arrière-plan.
          </Text>
          <View style={{ height: spacing.md }} />
          <Button
            big
            icon="play"
            label="Démarrer l'enregistrement"
            onPress={handleStart}
            loading={starting}
          />
        </>
      ) : null}
    </>
  );
}

// ---------------------------------------------------------------------------
// Pendant l'enregistrement
// ---------------------------------------------------------------------------
function RecordingView({ recorder, active }: { recorder: Recorder; active: ActiveRecording }) {
  const db = useSQLiteContext();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const { stats, orderedStops, elapsedMs, trackingRunning } = recorder;
  const withStops = active.with_stops === 1;
  const sens = directionLabel(active.line_name, active.direction);

  async function handleFinish() {
    const sure = await askChoice("Terminer le tracé ?", "Tu es arrivé au terminus ? Le GPS va s'arrêter.", [
      { label: "Terminer", value: "yes" },
      { label: "Continuer", value: "no", style: "cancel" },
    ]);
    if (sure === "no") return;
    try {
      setBusy(true);
      const result = await recorder.finish(async (oldPoints, newPoints) => {
        const choice = await askChoice(
          "Remplacer le tracé existant ?",
          `${active.line_code} (${sens}) a déjà un tracé de ${oldPoints} points.\nLe nouveau en compte ${newPoints}.`,
          [
            { label: "Remplacer", value: "replace", style: "destructive" },
            { label: "Garder l'ancien", value: "keep", style: "cancel" },
          ],
        );
        return choice === "replace";
      });
      if (result) {
        Alert.alert(
          result.saved ? "Tracé enregistré ✓" : "Ancien tracé conservé",
          `${result.pointsCount} points collectés.`,
        );
      }
    } catch (e) {
      showError(e);
    } finally {
      setBusy(false);
    }
  }

  async function handleAbandon() {
    const sure = await askChoice(
      "Abandonner ?",
      "Le tracé en cours sera supprimé. Cette action est définitive.",
      [
        { label: "Abandonner", value: "yes", style: "destructive" },
        { label: "Continuer", value: "no", style: "cancel" },
      ],
    );
    if (sure === "no") return;
    try {
      setBusy(true);
      await recorder.abandon();
    } catch (e) {
      showError(e);
    } finally {
      setBusy(false);
    }
  }

  async function handleUndo() {
    try {
      await undoLastOrder(db, active.line_direction_id);
      await recorder.refresh();
    } catch (e) {
      showError(e);
    }
  }

  async function handleResumeGps() {
    try {
      await recorder.resumeTracking();
    } catch (e) {
      showError(e);
    }
  }

  const lastStops = orderedStops.slice(-4);

  return (
    <>
      <Card title={`${active.line_code} · ${sens}`}>
        <Text style={styles.timer}>{formatDuration(elapsedMs)}</Text>
        <Text style={styles.hint}>
          {stats?.pointsCount ?? 0} points
          {stats?.lastAccuracyM != null ? ` · précision ±${Math.round(stats.lastAccuracyM)} m` : ""}
        </Text>
      </Card>

      {!trackingRunning ? (
        <Card title="⚠ Le GPS est arrêté">
          <Text style={styles.hint}>
            L'enregistrement existe mais le suivi s'est interrompu (redémarrage du téléphone ?).
          </Text>
          <Button label="Relancer le GPS" icon="refresh" onPress={handleResumeGps} />
        </Card>
      ) : null}

      {withStops ? (
        <Card title={`Arrêts ordonnés : ${orderedStops.length}`}>
          {lastStops.map((s) => (
            <Text key={s.id} style={styles.stopLine}>
              {s.ordre}. {s.name}
            </Text>
          ))}
          <Button big icon="flag" label="Arrêt atteint" onPress={() => setPickerOpen(true)} />
          {orderedStops.length > 0 ? (
            <Button variant="secondary" label="Annuler le dernier arrêt" onPress={handleUndo} />
          ) : null}
        </Card>
      ) : null}

      <View style={styles.actions}>
        <Button big icon="stop" label="Terminer le tracé" onPress={handleFinish} loading={busy} />
        <Button variant="danger" label="Abandonner" onPress={handleAbandon} disabled={busy} />
      </View>

      {withStops ? (
        <StopPickerModal
          visible={pickerOpen}
          recording={active}
          onClose={() => setPickerOpen(false)}
          onChanged={() => recorder.refresh().catch(showError)}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  switchRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  switchText: { flex: 1 },
  strong: { fontSize: fontSize.md, fontWeight: "700", color: colors.textPrimary },
  hint: { fontSize: fontSize.base, color: colors.textSecondary },
  timer: { fontSize: fontSize.huge, fontWeight: "800", color: colors.textPrimary },
  stopLine: { fontSize: fontSize.md, color: colors.textPrimary },
  actions: { gap: spacing.md, marginTop: spacing.sm },
});
