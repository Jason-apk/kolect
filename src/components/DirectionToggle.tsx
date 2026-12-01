// src/components/DirectionToggle.tsx — choix du sens (aller / retour) en un geste.
import type { Direction } from "@/db/types";
import { colors, fontSize, radius, spacing } from "@/theme/tokens";
import { Pressable, StyleSheet, Text, View } from "react-native";

type Props = {
  value: Direction;
  onChange: (direction: Direction) => void;
  labels?: Record<Direction, string>; // ex : "Ségbé → Campus"
  badges?: Partial<Record<Direction, string>>; // ex : "✓ 512 pts"
};

const DEFAULT_LABELS: Record<Direction, string> = { aller: "Aller", retour: "Retour" };

export function DirectionToggle({ value, onChange, labels = DEFAULT_LABELS, badges }: Props) {
  return (
    <View style={styles.row}>
      {(["aller", "retour"] as Direction[]).map((d) => {
        const active = value === d;
        return (
          <Pressable
            key={d}
            onPress={() => onChange(d)}
            style={[styles.option, active && styles.optionActive]}
          >
            <Text style={[styles.title, active && styles.textActive]}>
              {d === "aller" ? "Aller" : "Retour"}
            </Text>
            <Text style={[styles.sub, active && styles.textActive]} numberOfLines={2}>
              {labels[d]}
            </Text>
            {badges?.[d] ? (
              <Text style={[styles.badge, active && styles.textActive]}>{badges[d]}</Text>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: spacing.sm },
  option: {
    flex: 1,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.backgroundChip,
    gap: 2,
  },
  optionActive: { backgroundColor: colors.primary },
  title: { fontSize: fontSize.md, fontWeight: "800", color: colors.textPrimary },
  sub: { fontSize: fontSize.sm, color: colors.textSecondary },
  badge: { fontSize: fontSize.sm, color: colors.textSecondary, fontWeight: "700" },
  textActive: { color: colors.primaryText },
});
