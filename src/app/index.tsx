// src/app/index.tsx — Accueil : liste des lignes et des arrêts + bouton flottant d'actions.
import { Card } from "@/components/Card";
import { Button } from "@/components/Button";
import { Fab } from "@/components/Fab";
import { Screen } from "@/components/Screen";
import { directionLabel } from "@/core/format";
import { askChoice, showError } from "@/core/ui";
import {
  deleteLine,
  listLinesOverview,
  type LineOverview,
} from "@/features/lines/linesRepository";
import { getActiveRecording, type ActiveRecording } from "@/features/recording/recordingRepository";
import { deleteStop, listStopsWithLines, type StopWithLines } from "@/features/stops/stopsRepository";
import { colors, fontSize, radius, spacing } from "@/theme/tokens";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import { useSQLiteContext } from "expo-sqlite";
import { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

type Tab = "lines" | "stops";

export default function HomeScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("lines");
  const [lines, setLines] = useState<LineOverview[]>([]);
  const [stops, setStops] = useState<StopWithLines[]>([]);
  const [active, setActive] = useState<ActiveRecording | null>(null);

  const reload = useCallback(async () => {
    const [l, s, a] = await Promise.all([
      listLinesOverview(db),
      listStopsWithLines(db),
      getActiveRecording(db),
    ]);
    setLines(l);
    setStops(s);
    setActive(a);
  }, [db]);

  // Recharge à chaque retour sur l'accueil.
  useFocusEffect(
    useCallback(() => {
      reload().catch(showError);
    }, [reload]),
  );

  async function handleDeleteLine(line: LineOverview) {
    const choice = await askChoice(
      `Supprimer ${line.code} ?`,
      "Son tracé et le rattachement de ses arrêts seront supprimés. Les arrêts eux-mêmes sont conservés.",
      [
        { label: "Supprimer", value: "yes", style: "destructive" },
        { label: "Annuler", value: "no", style: "cancel" },
      ],
    );
    if (choice === "no") return;
    try {
      await deleteLine(db, line.id);
      await reload();
    } catch (e) {
      showError(e);
    }
  }

  async function handleDeleteStop(stop: StopWithLines) {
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
    <Screen
      title="REZO Collecte"
      showBack={false}
      floating={
        <Fab
          actions={[
            { label: "Exporter", icon: "share-outline", onPress: () => router.push("/exports") },
            { label: "Collecter un tracé", icon: "bus-outline", onPress: () => router.push("/line") },
            { label: "Collecter un arrêt", icon: "location-outline", onPress: () => router.push("/stop") },
            { label: "Nouvelle ligne", icon: "add-circle-outline", onPress: () => router.push("/line-new") },
          ]}
        />
      }
    >
      {active ? (
        <Card title="Enregistrement en cours">
          <Text style={styles.rowTitle}>
            {active.line_code} · {directionLabel(active.line_name, active.direction)}
            {active.with_stops === 1 ? " · avec arrêts" : ""}
          </Text>
          <Button label="Reprendre" icon="radio" onPress={() => router.push("/line")} />
        </Card>
      ) : null}

      <View style={styles.tabs}>
        <TabButton label={`Lignes (${lines.length})`} active={tab === "lines"} onPress={() => setTab("lines")} />
        <TabButton label={`Arrêts (${stops.length})`} active={tab === "stops"} onPress={() => setTab("stops")} />
      </View>

      {tab === "lines" ? (
        lines.length === 0 ? (
          <Text style={styles.empty}>Aucune ligne. Touche + pour en créer une.</Text>
        ) : (
          <>
            <Text style={styles.hint}>Touche une ligne pour collecter son tracé · appui long pour supprimer.</Text>
            {lines.map((l) => (
              <Pressable
                key={l.id}
                style={styles.row}
                onPress={() => router.push({ pathname: "/line", params: { lineId: String(l.id) } })}
                onLongPress={() => handleDeleteLine(l)}
              >
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>{l.code}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowTitle}>{l.name ?? "—"}</Text>
                  <Text style={styles.rowSub}>
                    Aller {l.aller_points > 0 ? "✓" : "–"} · Retour {l.retour_points > 0 ? "✓" : "–"} ·{" "}
                    {l.stops_count} arrêt(s)
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={20} color={colors.textMuted} />
              </Pressable>
            ))}
          </>
        )
      ) : stops.length === 0 ? (
        <Text style={styles.empty}>Aucun arrêt. Touche + puis « Collecter un arrêt ».</Text>
      ) : (
        <>
          <Text style={styles.hint}>Appui long sur un arrêt pour le supprimer.</Text>
          {stops.map((s) => (
            <Pressable key={s.id} style={styles.row} onLongPress={() => handleDeleteStop(s)}>
              <Ionicons name="location" size={22} color={colors.primary} />
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>{s.name}</Text>
                <Text style={styles.rowSub}>
                  {s.stop_code} · ±{Math.round(s.accuracy_m ?? 0)} m
                  {s.lines ? ` · ${s.lines}` : " · aucune ligne"}
                </Text>
              </View>
            </Pressable>
          ))}
        </>
      )}
    </Screen>
  );
}

function TabButton({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[styles.tab, active && styles.tabActive]}>
      <Text style={[styles.tabText, active && styles.tabTextActive]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tabs: { flexDirection: "row", gap: spacing.sm, marginBottom: spacing.md },
  tab: {
    flex: 1,
    alignItems: "center",
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.backgroundChip,
  },
  tabActive: { backgroundColor: colors.primary },
  tabText: { fontSize: fontSize.md, fontWeight: "700", color: colors.textPrimary },
  tabTextActive: { color: colors.primaryText },
  hint: { fontSize: fontSize.sm, color: colors.textSecondary, marginBottom: spacing.sm },
  empty: { textAlign: "center", color: colors.textSecondary, marginTop: spacing.xl, fontSize: fontSize.md },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    backgroundColor: colors.backgroundCard,
    borderRadius: radius.lg,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  badge: {
    minWidth: 52,
    alignItems: "center",
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.primary,
  },
  badgeText: { color: colors.primaryText, fontWeight: "800", fontSize: fontSize.md },
  rowTitle: { fontSize: fontSize.md, fontWeight: "700", color: colors.textPrimary },
  rowSub: { fontSize: fontSize.sm, color: colors.textSecondary },
});
