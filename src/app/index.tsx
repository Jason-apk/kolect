// src/app/index.tsx — Accueil : 3 gros boutons, un état en un coup d'œil.
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { Screen } from "@/components/Screen";
import { showError } from "@/core/ui";
import { DIRECTION_LABEL } from "@/db/types";
import { getAppCounts, type AppCounts } from "@/features/lines/linesRepository";
import {
  getActiveRecording,
  type ActiveRecording,
} from "@/features/recording/recordingRepository";
import { colors, fontSize, spacing } from "@/theme/tokens";
import { useFocusEffect, useRouter } from "expo-router";
import { useSQLiteContext } from "expo-sqlite";
import { useCallback, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

export default function HomeScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const [counts, setCounts] = useState<AppCounts | null>(null);
  const [active, setActive] = useState<ActiveRecording | null>(null);

  // Recharge à chaque retour sur l'accueil.
  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      Promise.all([getAppCounts(db), getActiveRecording(db)])
        .then(([c, a]) => {
          if (cancelled) return;
          setCounts(c);
          setActive(a);
        })
        .catch(showError);
      return () => {
        cancelled = true;
      };
    }, [db]),
  );

  return (
    <Screen title="REZO Collecte" showBack={false}>
      {active ? (
        <Card title="Enregistrement en cours">
          <Text style={styles.text}>
            {active.line_code} · {DIRECTION_LABEL[active.direction]}
            {active.with_stops === 1 ? " · avec arrêts" : ""}
          </Text>
          <Button
            label="Reprendre"
            icon="radio"
            onPress={() => router.push("/line")}
          />
        </Card>
      ) : null}

      <View style={styles.actions}>
        {/* TEMPORAIRE (étape 11) : sera remplacé par le bouton flottant à l'étape 16 */}
        <Button
          big
          variant="secondary"
          icon="add-circle"
          label="Créer une ligne"
          onPress={() => router.push("/line-new")}
        />
        <Button
          big
          icon="location"
          label="Collecter un arrêt"
          onPress={() => router.push("/stop")}
        />
        <Button
          big
          icon="bus"
          label="Collecter une ligne"
          onPress={() => router.push("/line")}
        />
        <Button
          big
          variant="secondary"
          icon="share-outline"
          label="Données & exports"
          onPress={() => router.push("/exports")}
        />
      </View>

      {counts ? (
        <Text style={styles.counts}>
          {counts.stops} arrêt(s) · {counts.directions} ligne(s)/sens ·{" "}
          {counts.tracks} tracé(s)
        </Text>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  actions: { gap: spacing.md, marginTop: spacing.md },
  text: { fontSize: fontSize.md, color: colors.textPrimary },
  counts: {
    marginTop: spacing.lg,
    textAlign: "center",
    color: colors.textSecondary,
    fontSize: fontSize.base,
  },
});
