// src/features/recording/StopPickerModal.tsx
// "Arrêt atteint" pendant un enregistrement AVEC arrêts : l'utilisateur choisit
// un arrêt proche déjà enregistré, OU crée un nouvel arrêt à sa position.
// Dans les deux cas, l'arrêt reçoit le prochain numéro d'ordre.
import { Button } from "@/components/Button";
import { toAppError } from "@/core/errors";
import { formatMeters } from "@/core/format";
import { haversineM } from "@/core/geo";
import { askChoice, showError } from "@/core/ui";
import {
  assignNextOrder,
  createStop,
  findNearbyStops,
  findStopsByName,
  listStopsOfLineDirection,
  type StopWithDistance,
} from "@/features/stops/stopsRepository";
import { colors, fontSize, radius, spacing } from "@/theme/tokens";
import * as Haptics from "expo-haptics";
import * as Location from "expo-location";
import { useSQLiteContext } from "expo-sqlite";
import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import type { ActiveRecording } from "./recordingRepository";

const NEARBY_RADIUS_M = 150;

type Props = {
  visible: boolean;
  recording: ActiveRecording;
  onClose: () => void;
  onChanged: () => void; // appelée après chaque arrêt ordonné
};

export function StopPickerModal({ visible, recording, onClose, onChanged }: Props) {
  const db = useSQLiteContext();
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [position, setPosition] = useState<Location.LocationObject | null>(null);
  const [nearby, setNearby] = useState<StopWithDistance[]>([]);
  const [newName, setNewName] = useState("");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.BestForNavigation,
      });
      setPosition(pos);
      const here = { lat: pos.coords.latitude, lon: pos.coords.longitude };
      const [near, inLine] = await Promise.all([
        findNearbyStops(db, here, NEARBY_RADIUS_M),
        listStopsOfLineDirection(db, recording.line_direction_id),
      ]);
      const alreadyOrdered = new Set(inLine.filter((s) => s.ordre !== null).map((s) => s.id));
      setNearby(near.filter((s) => !alreadyOrdered.has(s.id)));
    } catch (e) {
      setError(toAppError(e).userMessage);
    } finally {
      setLoading(false);
    }
  }, [db, recording.line_direction_id]);

  useEffect(() => {
    if (visible) {
      setNewName("");
      load();
    }
  }, [visible, load]);

  async function order(stopId: number) {
    const ordre = await assignNextOrder(db, recording.line_direction_id, stopId, Date.now());
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    onChanged();
    onClose();
    return ordre;
  }

  async function handlePickExisting(stop: StopWithDistance) {
    try {
      setBusy(true);
      await order(stop.id);
    } catch (e) {
      showError(e);
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateHere() {
    if (!position) return;
    try {
      setBusy(true);
      const here = { lat: position.coords.latitude, lon: position.coords.longitude };

      const sameName = await findStopsByName(db, newName);
      if (sameName.length > 0) {
        const closest = sameName
          .map((s) => ({ s, d: haversineM(here, s) }))
          .sort((a, b) => a.d - b.d)[0];
        const choice = await askChoice(
          "Un arrêt de ce nom existe",
          `« ${closest.s.name} » (${closest.s.stop_code}) est à ${formatMeters(closest.d)}.\n\nUtiliser cet arrêt, ou créer un arrêt séparé (autre côté de la route) ?`,
          [
            { label: "Utiliser l'existant", value: "use" },
            { label: "Créer un nouveau", value: "new" },
            { label: "Annuler", value: "cancel", style: "cancel" },
          ],
        );
        if (choice === "cancel") return;
        if (choice === "use") {
          await order(closest.s.id);
          return;
        }
      }

      const stop = await createStop(db, {
        name: newName,
        lat: here.lat,
        lon: here.lon,
        accuracyM: position.coords.accuracy ?? 50,
        samplesCount: 1,
        served: [{ lineCode: recording.line_code, direction: recording.direction }],
      });
      await order(stop.id);
    } catch (e) {
      showError(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <Text style={styles.title}>Arrêt atteint</Text>

          {loading ? (
            <View style={styles.center}>
              <ActivityIndicator color={colors.primary} />
              <Text style={styles.muted}>Position en cours…</Text>
            </View>
          ) : error ? (
            <View style={styles.center}>
              <Text style={styles.error}>{error}</Text>
              <Button label="Réessayer" variant="secondary" onPress={load} />
            </View>
          ) : (
            <>
              <Text style={styles.section}>Arrêts proches (non ordonnés)</Text>
              <ScrollView style={styles.list}>
                {nearby.length === 0 ? (
                  <Text style={styles.muted}>
                    Aucun arrêt enregistré à moins de {NEARBY_RADIUS_M} m. Crée-le ci-dessous.
                  </Text>
                ) : (
                  nearby.map((s) => (
                    <Pressable
                      key={s.id}
                      disabled={busy}
                      onPress={() => handlePickExisting(s)}
                      style={styles.row}
                    >
                      <Text style={styles.rowName}>{s.name}</Text>
                      <Text style={styles.rowDist}>{formatMeters(s.distanceM)}</Text>
                    </Pressable>
                  ))
                )}
              </ScrollView>

              <Text style={styles.section}>Nouvel arrêt ici</Text>
              <TextInput
                style={styles.input}
                value={newName}
                onChangeText={setNewName}
                placeholder="Nom de l'arrêt"
                placeholderTextColor={colors.textMuted}
              />
              <Button
                label="Créer ici et ordonner"
                onPress={handleCreateHere}
                disabled={newName.trim().length === 0}
                loading={busy}
              />
            </>
          )}
          <Button label="Fermer" variant="secondary" onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.4)" },
  sheet: {
    backgroundColor: colors.backgroundCard,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    padding: spacing.lg,
    gap: spacing.sm,
    maxHeight: "85%",
  },
  title: { fontSize: fontSize.lg, fontWeight: "800", color: colors.textPrimary },
  section: { fontSize: fontSize.base, fontWeight: "700", color: colors.textSecondary, marginTop: spacing.sm },
  list: { maxHeight: 200 },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.backgroundChip,
    marginBottom: spacing.sm,
  },
  rowName: { fontSize: fontSize.md, color: colors.textPrimary, fontWeight: "600", flex: 1 },
  rowDist: { fontSize: fontSize.base, color: colors.textSecondary },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    fontSize: fontSize.md,
    color: colors.textPrimary,
  },
  center: { alignItems: "center", gap: spacing.md, paddingVertical: spacing.lg },
  muted: { color: colors.textSecondary, fontSize: fontSize.base },
  error: { color: colors.statusRose, fontSize: fontSize.base, textAlign: "center" },
});
