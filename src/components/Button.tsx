// src/components/Button.tsx
import { colors, fontSize, radius, spacing } from "@/theme/tokens";
import { Ionicons } from "@expo/vector-icons";
import { ActivityIndicator, Pressable, StyleSheet, Text } from "react-native";

type Props = {
  label: string;
  onPress: () => void;
  variant?: "primary" | "secondary" | "danger";
  icon?: keyof typeof Ionicons.glyphMap;
  disabled?: boolean;
  loading?: boolean;
  big?: boolean;
};

export function Button({
  label,
  onPress,
  variant = "primary",
  icon,
  disabled = false,
  loading = false,
  big = false,
}: Props) {
  const isDisabled = disabled || loading;
  const textColor = variant === "secondary" ? colors.textPrimary : colors.primaryText;
  const background =
    variant === "primary"
      ? colors.primary
      : variant === "danger"
        ? colors.statusRose
        : colors.backgroundChip;

  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      style={({ pressed }) => [
        styles.base,
        big && styles.big,
        { backgroundColor: background, opacity: isDisabled ? 0.5 : pressed ? 0.85 : 1 },
      ]}
    >
      {loading ? (
        <ActivityIndicator color={textColor} />
      ) : (
        <>
          {icon ? <Ionicons name={icon} size={big ? 26 : 20} color={textColor} /> : null}
          <Text style={[styles.label, big && styles.labelBig, { color: textColor }]}>
            {label}
          </Text>
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.md,
  },
  big: { paddingVertical: spacing.lg, borderRadius: radius.lg },
  label: { fontSize: fontSize.md, fontWeight: "700" },
  labelBig: { fontSize: fontSize.lg },
});
