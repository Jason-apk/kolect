// src/app/stop.tsx — Collecter un arrêt : nom + lignes desservies + position GPS précise.
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { Chip } from "@/components/Chip";
import { LinePicker } from "@/components/LinePicker";
import { Screen } from "@/components/Screen";
import { formatMeters, gradeAccuracy, type AccuracyLevel } from "@/core/format";
import { haversineM } from "@/core/geo";
import { askChoice, showError } from "@/core/ui";
import { DIRECTION_LABEL, type Direction, type StopRow } from "@/db/types";
import { useStopCapture, type StopCapture } from "@/features/gps/useStopCapture";
import { listLineCodes, normalizeLineCode } from "@/features/lines/linesRepository";
import {
  createStop,
  findStopsByName,
  overwriteStop,
  type NewStopInput,
  type ServedLine,
} from "@/features/stops/stopsRepository";
import { colors, fontSize, radius, spacing } from "@/theme/tokens";
import { useSQLiteContext } from "expo-sqlite";
import { useEffect, useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";

const LEVEL_COLOR: Record<AccuracyLevel, string> = {
  good: colors.statusGreen,
  ok: colors.statusAmber,
  bad: colors.statusRose,
};

export default function CollectStopScreen() {
  const db = useSQLiteContext();
  const capture = useStopCapture();

  const [name, setName] = useState("");
  const [served, setServed] = useState<ServedLine[]>([]);
  const [lineCode, setLineCode] = useState("");
  const [direction, setDirection] = useState<Direction>("aller");
  const [knownLines, setKnownLines] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [lastSaved, setLastSaved] = useState<string | null>(null);

  useEffect(() => {
    listLineCodes(db).then(setKnownLines).catch(showError);
  }, [db]);

  function addServedLine() {
    try {
      const code = normalizeLineCode(lineCode);
      const exists = served.some((s) => s.lineCode === code && s.direction === direction);
      if (!exists) setServed([...served, { lineCode: code, direction }]);
      setLineCode("");
    } catch (e) {
      showError(e);
    }
  }

  const missing: string[] = [];
  if (name.trim().length === 0) missing.push("le nom");
  if (served.length === 0) missing.push("au moins une ligne");
  if (capture.status !== "done") missing.push("la position GPS");
  const canSave = missing.length === 0 && !saving;

  async function handleSave() {
    const pos = capture.result;
    if (!pos) return;
    try {
      setSaving(true);
      const input: NewStopInput = {
        name,
        lat: pos.lat,
        lon: pos.lon,
        accuracyM: pos.accuracyM,
        samplesCount: pos.samplesCount,
        served,
      };

      let saved: StopRow;
      const sameName = await findStopsByName(db, name);
      if (sameName.length > 0) {
        const closest = sameName
          .map((s) => ({ s, d: haversineM(pos, s) }))
          .sort((a, b) => a.d - b.d)[0];
        const choice = await askChoice(
          "Cet arrêt existe déjà",
          `« ${closest.s.name} » (${closest.s.stop_code}) est déjà enregistré, à ${formatMeters(closest.d)} de ta position.\n\n• Écraser : remplace sa position GPS et ses lignes par celles-ci.\n• Créer un nouveau : garde l'ancien (ex : autre côté de la route).`,
          [
            { label: "Écraser", value: "overwrite", style: "destructive" },
            { label: "Créer un nouveau", value: "new" },
            { label: "Annuler", value: "cancel", style: "cancel" },
          ],
        );
        if (choice === "cancel") return;
        saved =
          choice === "overwrite"
            ? await overwriteStop(db, closest.s.id, input)
            : await createStop(db, input);
      } else {
        saved = await createStop(db, input);
      }

      setLastSaved(`✓ « ${saved.name} » enregistré (${saved.stop_code}, ±${Math.round(pos.accuracyM)} m)`);
      setName(""); // on garde les lignes : l'arrêt suivant est souvent sur la même ligne
      capture.reset();
      setKnownLines(await listLineCodes(db));
    } catch (e) {
      showError(e);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen title="Collecter un arrêt">
      {lastSaved ? <Text style={styles.success}>{lastSaved}</Text> : null}

      <Card title="1. Nom de l'arrêt">
        <TextInput
          style={styles.input}
          value={name}
          onChangeText={setName}
          placeholder="ex : Pharmacie Dieu Donné"
          placeholderTextColor={colors.textMuted}
        />
      </Card>

      <Card title="2. Lignes qui passent ici">
        {served.length > 0 ? (
          <View style={styles.chips}>
            {served.map((s, i) => (
              <Chip
                key={`${s.lineCode}-${s.direction}`}
                label={`${s.lineCode} · ${DIRECTION_LABEL[s.direction]}`}
                selected
                onRemove={() => setServed(served.filter((_, idx) => idx !== i))}
              />
            ))}
          </View>
        ) : null}
        <LinePicker
          knownLines={knownLines}
          lineCode={lineCode}
          direction={direction}
          onChangeLineCode={setLineCode}
          onChangeDirection={setDirection}
        />
        <Button
          label="Ajouter cette ligne"
          variant="secondary"
          icon="add"
          onPress={addServedLine}
          disabled={lineCode.trim().length === 0}
        />
      </Card>

      <Card title="3. Position GPS">
        <CapturePanel capture={capture} />
      </Card>

      <Button
        big
        icon="save"
        label="Enregistrer l'arrêt"
        onPress={handleSave}
        disabled={!canSave}
        loading={saving}
      />
      {missing.length > 0 ? (
        <Text style={styles.hint}>Il manque : {missing.join(", ")}.</Text>
      ) : null}
    </Screen>
  );
}

function CapturePanel({ capture }: { capture: StopCapture }) {
  if (capture.status === "idle") {
    return (
      <>
        <Text style={styles.hint}>
          Place-toi à l'arrêt, à découvert, et ne bouge pas pendant la capture (~10 s).
        </Text>
        <Button icon="locate" label="Capturer la position" onPress={capture.start} />
      </>
    );
  }

  if (capture.status === "capturing") {
    const current = capture.currentAccuracyM;
    return (
      <>
        <Text style={styles.big}>
          {capture.collected} / {capture.target} mesures
        </Text>
        <Text style={styles.hint}>
          {current === null
            ? "Recherche du signal GPS…"
            : `Précision actuelle : ±${Math.round(current)} m (on garde ≤ 15 m)`}
        </Text>
        <Button variant="secondary" label="Annuler" onPress={capture.reset} />
      </>
    );
  }

  if (capture.status === "error") {
    return (
      <>
        <Text style={styles.error}>{capture.error}</Text>
        <Button icon="refresh" label="Réessayer" onPress={capture.start} />
      </>
    );
  }

  const r = capture.result!;
  const grade = gradeAccuracy(r.accuracyM);
  return (
    <>
      <Text style={[styles.big, { color: LEVEL_COLOR[grade.level] }]}>
        ±{r.accuracyM.toFixed(1)} m · {grade.label}
      </Text>
      <Text style={styles.hint}>
        {r.lat.toFixed(6)}, {r.lon.toFixed(6)} — {r.samplesCount} mesures retenues
      </Text>
      <Button variant="secondary" icon="refresh" label="Refaire la capture" onPress={capture.start} />
    </>
  );
}

const styles = StyleSheet.create({
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    fontSize: fontSize.md,
    color: colors.textPrimary,
    backgroundColor: colors.background,
  },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  big: { fontSize: fontSize.lg, fontWeight: "800", color: colors.textPrimary },
  hint: { fontSize: fontSize.base, color: colors.textSecondary, marginTop: spacing.xs },
  error: { fontSize: fontSize.base, color: colors.statusRose },
  success: {
    backgroundColor: colors.backgroundCard,
    color: colors.statusGreen,
    fontWeight: "700",
    padding: spacing.md,
    borderRadius: radius.md,
    marginBottom: spacing.md,
  },
});
