// src/components/LinePicker.tsx
// Choix d'une ligne (code libre + raccourcis vers les lignes déjà connues) et d'un sens.
import { DIRECTION_LABEL, type Direction } from "@/db/types";
import { colors, fontSize, radius, spacing } from "@/theme/tokens";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { Chip } from "./Chip";

type Props = {
  knownLines: string[];
  lineCode: string;
  direction: Direction;
  onChangeLineCode: (code: string) => void;
  onChangeDirection: (direction: Direction) => void;
};

export function LinePicker({
  knownLines,
  lineCode,
  direction,
  onChangeLineCode,
  onChangeDirection,
}: Props) {
  const typed = lineCode.trim().toUpperCase();
  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>Ligne</Text>
      <TextInput
        style={styles.input}
        value={lineCode}
        onChangeText={onChangeLineCode}
        placeholder="ex : L18"
        placeholderTextColor={colors.textMuted}
        autoCapitalize="characters"
        autoCorrect={false}
      />
      {knownLines.length > 0 ? (
        <View style={styles.row}>
          {knownLines.map((code) => (
            <Chip
              key={code}
              label={code}
              selected={typed === code}
              onPress={() => onChangeLineCode(code)}
            />
          ))}
        </View>
      ) : null}

      <Text style={styles.label}>Sens</Text>
      <View style={styles.row}>
        {(["aller", "retour"] as Direction[]).map((d) => (
          <Pressable
            key={d}
            onPress={() => onChangeDirection(d)}
            style={[styles.dir, direction === d && styles.dirActive]}
          >
            <Text style={[styles.dirText, direction === d && styles.dirTextActive]}>
              {DIRECTION_LABEL[d]}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm },
  label: { fontSize: fontSize.base, color: colors.textSecondary, fontWeight: "600" },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    fontSize: fontSize.md,
    color: colors.textPrimary,
    backgroundColor: colors.background,
  },
  row: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  dir: {
    flex: 1,
    alignItems: "center",
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.backgroundChip,
  },
  dirActive: { backgroundColor: colors.primary },
  dirText: { fontSize: fontSize.md, fontWeight: "700", color: colors.textPrimary },
  dirTextActive: { color: colors.primaryText },
});
