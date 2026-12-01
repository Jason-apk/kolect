// src/app/exports.tsx — Données collectées + exports (CSV / TXT / TS).
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { Chip } from "@/components/Chip";
import { Screen } from "@/components/Screen";
import { askChoice, showError } from "@/core/ui";
import { DIRECTION_LABEL, type StopRow } from "@/db/types";
import {
  exportLineDirection,
  exportStops,
  type StopsFormat,
} from "@/features/export/exportService";
import {
  copyExport,
  shareExport,
  type ExportFile,
} from "@/features/export/shareFile";
import {
  listLineDirectionSummaries,
  type LineDirectionSummary,
} from "@/features/lines/linesRepository";
import { deleteStop, listStops } from "@/features/stops/stopsRepository";
import { colors, fontSize, radius, spacing } from "@/theme/tokens";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "expo-router";
import { useSQLiteContext } from "expo-sqlite";
import { useCallback, useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";

const FORMATS: StopsFormat[] = ["csv", "txt", "ts"];
const ALL = "ALL";

export default function ExportsScreen() {
  const db = useSQLiteContext();
  const [summaries, setSummaries] = useState<LineDirectionSummary[]>([]);
  const [stops, setStops] = useState<StopRow[]>([]);
  const [scope, setScope] = useState<string>(ALL);
  const [format, setFormat] = useState<StopsFormat>("csv");
  const [selectedLd, setSelectedLd] = useState<number | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const [s, st] = await Promise.all([
      listLineDirectionSummaries(db),
      listStops(db),
    ]);
    setSummaries(s);
    setStops(st);
    setSelectedLd(
      (current) =>
        current ?? s.find((x) => x.points_count > 0)?.line_direction_id ?? null,
    );
  }, [db]);

  useFocusEffect(
    useCallback(() => {
      reload().catch(showError);
    }, [reload]),
  );

  const lineCodes = [...new Set(summaries.map((s) => s.line_code))];

  async function run(
    label: string,
    build: () => Promise<ExportFile>,
    action: "share" | "copy",
  ) {
    try {
      setBusy(label);
      const file = await build();
      if (action === "share") {
        await shareExport(file);
      } else {
        await copyExport(file);
        Alert.alert(
          "Copié ✓",
          `${file.filename}\ncopié dans le presse-papiers.`,
        );
      }
    } catch (e) {
      showError(e);
    } finally {
      setBusy(null);
    }
  }

  const buildStops = () =>
    exportStops(db, scope === ALL ? undefined : scope, format);
  const buildLine = () => {
    if (selectedLd === null) throw new Error("no selection");
    return exportLineDirection(db, selectedLd);
  };

  async function handleDeleteStop(stop: StopRow) {
    const choice = await askChoice(
      "Supprimer cet arrêt ?",
      `« ${stop.name} » (${stop.stop_code}) sera supprimé, ainsi que son rattachement aux lignes.`,
      [
        { label: "Supprimer", value: "yes", style: "destructive" },
        { label: "Annuler", value: "no", style: "cancel" },
      ],
    );
    if (choice === "no") return;
    try {
      await deleteStop(db, stop.id);
      await reload();
    } catch (e) {
      showError(e);
    }
  }

  return (
    <Screen title="Données & exports">
      <Card title="Arrêts">
        <Text style={styles.label}>Quoi ?</Text>
        <View style={styles.chips}>
          <Chip
            label="Tout le réseau"
            selected={scope === ALL}
            onPress={() => setScope(ALL)}
          />
          {lineCodes.map((code) => (
            <Chip
              key={code}
              label={code}
              selected={scope === code}
              onPress={() => setScope(code)}
            />
          ))}
        </View>
        <Text style={styles.label}>Format</Text>
        <View style={styles.chips}>
          {FORMATS.map((f) => (
            <Chip
              key={f}
              label={f.toUpperCase()}
              selected={format === f}
              onPress={() => setFormat(f)}
            />
          ))}
        </View>
        <View style={styles.buttons}>
          <Button
            label="Partager"
            icon="share-outline"
            onPress={() => run("stops-share", buildStops, "share")}
            loading={busy === "stops-share"}
            disabled={busy !== null}
          />
          <Button
            variant="secondary"
            label="Copier"
            icon="copy-outline"
            onPress={() => run("stops-copy", buildStops, "copy")}
            loading={busy === "stops-copy"}
            disabled={busy !== null}
          />
        </View>
      </Card>

      <Card title="Ligne + sens (tracé + arrêts, CSV)">
        {summaries.length === 0 ? (
          <Text style={styles.muted}>
            Aucune ligne collectée pour l'instant.
          </Text>
        ) : (
          summaries.map((s) => {
            const selected = s.line_direction_id === selectedLd;
            const incomplete =
              s.stops_count > 0 && s.ordered_count < s.stops_count;
            return (
              <Pressable
                key={s.line_direction_id}
                onPress={() => setSelectedLd(s.line_direction_id)}
                style={[styles.ldRow, selected && styles.ldRowSelected]}
              >
                <Text style={styles.ldTitle}>
                  {s.line_code} · {DIRECTION_LABEL[s.direction]}
                </Text>
                <Text style={styles.muted}>
                  {s.points_count > 0
                    ? `tracé ${s.points_count} pts`
                    : "pas de tracé"}{" "}
                  · {s.stops_count} arrêt(s)
                  {s.stops_count > 0 ? ` (${s.ordered_count} ordonnés)` : ""}
                </Text>
                {incomplete ? (
                  <Text style={styles.warn}>
                    Ordre incomplet : sera déduit du tracé à l'export.
                  </Text>
                ) : null}
              </Pressable>
            );
          })
        )}
        <View style={styles.buttons}>
          <Button
            label="Partager"
            icon="share-outline"
            onPress={() => run("line-share", buildLine, "share")}
            loading={busy === "line-share"}
            disabled={busy !== null || selectedLd === null}
          />
          <Button
            variant="secondary"
            label="Copier"
            icon="copy-outline"
            onPress={() => run("line-copy", buildLine, "copy")}
            loading={busy === "line-copy"}
            disabled={busy !== null || selectedLd === null}
          />
        </View>
      </Card>

      <Card title={`Mes arrêts (${stops.length})`}>
        {stops.length === 0 ? (
          <Text style={styles.muted}>Aucun arrêt collecté.</Text>
        ) : (
          stops.map((s) => (
            <View key={s.id} style={styles.stopRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.ldTitle}>{s.name}</Text>
                <Text style={styles.muted}>
                  {s.stop_code} · ±{Math.round(s.accuracy_m ?? 0)} m
                </Text>
              </View>
              <Pressable onPress={() => handleDeleteStop(s)} hitSlop={10}>
                {" "}
                <Ionicons
                  name="trash-outline"
                  size={22}
                  color={colors.statusRose}
                />
              </Pressable>
            </View>
          ))
        )}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  label: {
    fontSize: fontSize.base,
    color: colors.textSecondary,
    fontWeight: "600",
  },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  buttons: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.sm },
  muted: { fontSize: fontSize.base, color: colors.textSecondary },
  warn: { fontSize: fontSize.sm, color: colors.statusAmber },
  ldRow: {
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.backgroundChip,
    borderWidth: 2,
    borderColor: "transparent",
    gap: 2,
  },
  ldRowSelected: { borderColor: colors.primary },
  ldTitle: {
    fontSize: fontSize.md,
    fontWeight: "700",
    color: colors.textPrimary,
  },
  stopRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
});

//
