// src/app/stop.tsx — Collecter un arrêt : nom + lignes (liste) + sens (une fois) + position GPS.
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { DirectionToggle } from "@/components/DirectionToggle";
import { MultiDropdown } from "@/components/Dropdown";
import { Screen } from "@/components/Screen";
import { directionLabel, formatMeters, gradeAccuracy, type AccuracyLevel } from "@/core/format";
import { haversineM } from "@/core/geo";
import { getPref, setPref } from "@/core/prefs";
import { askChoice, showError } from "@/core/ui";
import type { Direction, LineRow, StopRow } from "@/db/types";
import { WEAK_ACCURACY_M, useStopCapture, type StopCapture } from "@/features/gps/useStopCapture";
import { listLines } from "@/features/lines/linesRepository";
import {
  createStop,
  findStopsByName,
  overwriteStop,
  type NewStopInput,
} from "@/features/stops/stopsRepository";
import { colors, fontSize, radius, spacing } from "@/theme/tokens";
import { useFocusEffect, useRouter } from "expo-router";
import { useSQLiteContext } from "expo-sqlite";
import { useCallback, useEffect, useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";

const STOP_NAME_PREFIX = "Arrêt";
const PREF_DIRECTION = "stop.direction";

/** "  pharmacie X " -> "Arrêt pharmacie X" (sans doubler le préfixe si l'utilisateur l'a tapé). */
function buildStopName(typed: string): string {
  const clean = typed.trim().replace(/^arr[êe]t\s+/i, "");
  return `${STOP_NAME_PREFIX} ${clean}`;
}

const LEVEL_COLOR: Record<AccuracyLevel, string> = {
  good: colors.statusGreen,
  ok: colors.statusAmber,
  bad: colors.statusRose,
};

function signalColor(accuracyM: number | null): string {
  if (accuracyM === null) return colors.statusGray;
  if (accuracyM <= 10) return colors.statusGreen;
  if (accuracyM <= WEAK_ACCURACY_M) return colors.statusAmber;
  return colors.statusRose;
}

export default function CollectStopScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const capture = useStopCapture();

  const [typedName, setTypedName] = useState("");
  const [lines, setLines] = useState<LineRow[]>([]);
  const [lineIds, setLineIds] = useState<number[]>([]);
  const [direction, setDirection] = useState<Direction>("aller");
  const [saving, setSaving] = useState(false);
  const [lastSaved, setLastSaved] = useState<string | null>(null);

  // Les lignes sont rechargées à chaque retour sur l'écran (ex : après en avoir créé une).
  useFocusEffect(
    useCallback(() => {
      listLines(db).then(setLines).catch(showError);
    }, [db]),
  );

  // Le dernier sens utilisé est mémorisé : moins d'effort pour le collecteur.
  useEffect(() => {
    getPref(PREF_DIRECTION).then((v) => {
      if (v === "aller" || v === "retour") setDirection(v);
    });
  }, []);

  function changeDirection(d: Direction) {
    setDirection(d);
    setPref(PREF_DIRECTION, d);
  }

  const selectedLines = lines.filter((l) => lineIds.includes(l.id));

  const missing: string[] = [];
  if (typedName.trim().length === 0) missing.push("le nom");
  if (lineIds.length === 0) missing.push("au moins une ligne");
  if (capture.status !== "done") missing.push("la position GPS");
  const canSave = missing.length === 0 && !saving;

  async function handleSave() {
    const pos = capture.result;
    if (!pos) return;
    try {
      setSaving(true);

      // Garde-fou qualité : on prévient si la précision est faible.
      if (pos.accuracyM > WEAK_ACCURACY_M) {
        const choice = await askChoice(
          "Précision faible",
          `La position est à ±${Math.round(pos.accuracyM)} m. Mieux vaut refaire la capture à découvert.`,
          [
            { label: "Enregistrer quand même", value: "save" },
            { label: "Refaire", value: "redo", style: "cancel" },
          ],
        );
        if (choice === "redo") {
          capture.reset();
          return;
        }
      }

      const name = buildStopName(typedName);
      const input: NewStopInput = {
        name,
        lat: pos.lat,
        lon: pos.lon,
        accuracyM: pos.accuracyM,
        samplesCount: pos.samplesCount,
        served: lineIds.map((lineId) => ({ lineId, direction })),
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
      setTypedName(""); // on garde lignes et sens : l'arrêt suivant est souvent sur la même ligne
      capture.reset();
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
        <View style={styles.nameRow}>
          <View style={styles.prefix}>
            <Text style={styles.prefixText}>{STOP_NAME_PREFIX}</Text>
          </View>
          <TextInput
            style={styles.nameInput}
            value={typedName}
            onChangeText={setTypedName}
            placeholder="Pharmacie Dieu Donné"
            placeholderTextColor={colors.textMuted}
          />
        </View>
      </Card>

      <Card title="2. Lignes et sens">
        <MultiDropdown
          placeholder="Choisir les lignes qui passent ici"
          options={lines.map((l) => ({
            value: l.id,
            label: `${l.code} · ${l.name ?? ""}`,
            shortLabel: l.code,
          }))}
          value={lineIds}
          onChange={setLineIds}
          empty={{
            text: "Aucune ligne enregistrée. Crée d'abord une ligne.",
            actionLabel: "Créer une ligne",
            onAction: () => router.push("/line-new"),
          }}
        />
        <Text style={styles.label}>Sens (le même pour toutes les lignes de cet arrêt)</Text>
        <DirectionToggle value={direction} onChange={changeDirection} />
        {selectedLines.map((l) => (
          <Text key={l.id} style={styles.hint}>
            {l.code} : {directionLabel(l.name, direction)}
          </Text>
        ))}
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
        <Text style={[styles.hint, styles.center]}>Il manque : {missing.join(", ")}.</Text>
      ) : null}
    </Screen>
  );
}

function CapturePanel({ capture }: { capture: StopCapture }) {
  const acc = capture.signalAccuracyM;

  if (capture.permissionError) {
    return (
      <>
        <Text style={styles.error}>{capture.permissionError}</Text>
        <Button label="Réessayer" icon="refresh" onPress={capture.retryPermission} />
      </>
    );
  }

  const signal = (
    <View style={styles.signalRow}>
      <View style={[styles.dot, { backgroundColor: signalColor(acc) }]} />
      <Text style={styles.signalText}>
        {acc === null ? "Recherche du signal GPS…" : `Signal GPS : ±${Math.round(acc)} m`}
      </Text>
    </View>
  );

  if (capture.status === "measuring") {
    return (
      <>
        {signal}
        <View style={styles.track}>
          <View style={[styles.fill, { width: `${Math.round(capture.progress * 100)}%` }]} />
        </View>
        <Text style={styles.hint}>Mesure en cours : ne bouge pas…</Text>
        <Button variant="secondary" label="Annuler" onPress={capture.reset} />
      </>
    );
  }

  if (capture.status === "done" && capture.result) {
    const r = capture.result;
    const grade = gradeAccuracy(r.accuracyM);
    return (
      <>
        <Text style={[styles.big, { color: LEVEL_COLOR[grade.level] }]}>
          ±{r.accuracyM.toFixed(1)} m · {grade.label}
        </Text>
        <Text style={styles.hint}>
          {r.lat.toFixed(6)}, {r.lon.toFixed(6)}
        </Text>
        <Button variant="secondary" icon="refresh" label="Refaire la capture" onPress={capture.capture} />
      </>
    );
  }

  return (
    <>
      {signal}
      {capture.status === "error" ? <Text style={styles.error}>{capture.error}</Text> : null}
      {acc !== null && acc > WEAK_ACCURACY_M ? (
        <Text style={styles.hint}>
          Signal faible : avance à découvert, loin des bâtiments, et patiente quelques secondes.
        </Text>
      ) : (
        <Text style={styles.hint}>Reste immobile près du poteau d'arrêt (10 secondes).</Text>
      )}
      <Button icon="locate" label="Capturer la position" onPress={capture.capture} disabled={acc === null} />
    </>
  );
}

const styles = StyleSheet.create({
  nameRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  prefix: {
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.backgroundChip,
  },
  prefixText: { fontSize: fontSize.md, fontWeight: "800", color: colors.primary },
  nameInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    fontSize: fontSize.md,
    color: colors.textPrimary,
    backgroundColor: colors.background,
  },
  label: { fontSize: fontSize.base, color: colors.textSecondary, fontWeight: "600" },
  hint: { fontSize: fontSize.base, color: colors.textSecondary },
  center: { textAlign: "center", marginTop: spacing.sm },
  big: { fontSize: fontSize.lg, fontWeight: "800" },
  error: { fontSize: fontSize.base, color: colors.statusRose },
  success: {
    backgroundColor: colors.backgroundCard,
    color: colors.statusGreen,
    fontWeight: "700",
    padding: spacing.md,
    borderRadius: radius.md,
    marginBottom: spacing.md,
  },
  signalRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  dot: { width: 12, height: 12, borderRadius: 6 },
  signalText: { fontSize: fontSize.md, fontWeight: "700", color: colors.textPrimary },
  track: { height: 10, borderRadius: 5, backgroundColor: colors.backgroundChip, overflow: "hidden" },
  fill: { height: 10, backgroundColor: colors.primary },
});
