// src/app/line-new.tsx — Créer une ligne (code + nom), indépendamment de toute collecte.
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { Screen } from "@/components/Screen";
import { showError } from "@/core/ui";
import { createLine } from "@/features/lines/linesRepository";
import { colors, fontSize, radius, spacing } from "@/theme/tokens";
import { useRouter } from "expo-router";
import { useSQLiteContext } from "expo-sqlite";
import { useState } from "react";
import { Alert, StyleSheet, Text, TextInput } from "react-native";

export default function NewLineScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);

  async function handleSave() {
    try {
      setSaving(true);
      const line = await createLine(db, code, name);
      Alert.alert("Ligne créée ✓", `${line.code} · ${line.name}`, [
        { text: "OK", onPress: () => router.back() },
      ]);
    } catch (e) {
      showError(e); // message clair : code invalide, ligne déjà existante...
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen title="Nouvelle ligne">
      <Card title="Code de la ligne">
        <TextInput
          style={styles.input}
          value={code}
          onChangeText={setCode}
          placeholder="ex : L12"
          placeholderTextColor={colors.textMuted}
          autoCapitalize="characters"
          autoCorrect={false}
        />
      </Card>

      <Card title="Nom de la ligne">
        <TextInput
          style={styles.input}
          value={name}
          onChangeText={setName}
          placeholder="ex : Ségbé - Campus"
          placeholderTextColor={colors.textMuted}
        />
        <Text style={styles.hint}>
          Format « départ - terminus ». Le sens « aller » ira du départ au
          terminus, le « retour » en sens inverse.
        </Text>
      </Card>

      <Button
        big
        icon="checkmark"
        label="Créer la ligne"
        onPress={handleSave}
        disabled={code.trim().length === 0 || name.trim().length === 0}
        loading={saving}
      />
    </Screen>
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
  hint: { fontSize: fontSize.base, color: colors.textSecondary },
});
