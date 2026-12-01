// src/app/line.tsx — Collecter une ligne : préparation, puis enregistrement du tracé.
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { LinePicker } from "@/components/LinePicker";
import { Screen } from "@/components/Screen";
import { formatDuration } from "@/core/format";
import { askChoice, showError } from "@/core/ui";
import { DIRECTION_LABEL, type Direction } from "@/db/types";
import {
  getOrCreateLineDirectionId,
  listLineCodes,
  normalizeLineCode,
} from "@/features/lines/linesRepository";
import type { ActiveRecording } from "@/features/recording/recordingRepository";
import { StopPickerModal } from "@/features/recording/StopPickerModal";
import { useRecorder, type Recorder } from "@/features/recording/useRecorder";
import { countOrderedStops, resetOrders, undoLastOrder } from "@/features/stops/stopsRepository";
import { colors, fontSize, spacing } from "@/theme/tokens";
import { useSQLiteContext } from "expo-sqlite";
import { useEffect, useState } from "react";
import { ActivityIndicator, Alert, StyleSheet, Switch, Text, View } from "react-native";

export default function CollectLineScreen() {
  const recorder = useRecorder();
  return (
    <Screen title="Collecter une ligne">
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
// Avant l'enregistrement : choix de la ligne, du sens, avec/sans arrêts
// ---------------------------------------------------------------------------
function SetupView({ recorder }: { recorder: Recorder }) {
  const db = useSQLiteContext();
  const [lineCode, setLineCode] = useState("");
  const [direction, setDirection] = useState<Direction>("aller");
  const [withStops, setWithStops] = useState(false);
  const [knownLines, setKnownLines] = useState<string[]>([]);
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    listLineCodes(db).then(setKnownLines).catch(showError);
  }, [db]);

  async function handleStart() {
    try {
      setStarting(true);
      const code = normalizeLineCode(lineCode);
      const ldId = await getOrCreateLineDirectionId(db, code, direction);

      if (withStops) {
        const ordered = await countOrderedStops(db, ldId);
        if (ordered > 0) {
          const choice = await askChoice(
            "Un ordre existe déjà",
            `${code} · ${DIRECTION_LABEL[direction]} a déjà ${ordered} arrêt(s) ordonné(s).\n\nContinuer effacera cet ordre et le remplacera par celui que tu vas enregistrer.`,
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
      <Card title="Quelle ligne, quel sens ?">
        <LinePicker
          knownLines={knownLines}
          lineCode={lineCode}
          direction={direction}
          onChangeLineCode={setLineCode}
          onChangeDirection={setDirection}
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
        disabled={lineCode.trim().length === 0}
        loading={starting}
      />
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
          `${active.line_code} · ${DIRECTION_LABEL[active.direction]} a déjà un tracé de ${oldPoints} points.\nLe nouveau en compte ${newPoints}.`,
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
      <Card title={`${active.line_code} · ${DIRECTION_LABEL[active.direction]}`}>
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
